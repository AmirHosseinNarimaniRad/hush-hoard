// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Hush Hoard
/// @notice A confidential push-your-luck game. Thieves grab coins from a sleeping dragon's hoard.
///         Every coin makes noise. Nobody knows how much noise wakes the dragon, and nobody knows
///         how much the others took.
/// @dev Unaudited, testnet only.
///
/// Confidentiality model:
/// - `threshold` and `noise` are only ever readable by this contract until the match ends.
///   `noise` itself is never made decryptable; at the end every grab is revealed, so the final
///   noise can be recomputed from public values.
/// - Each grab is stored per round and per seat. Nobody can decrypt it until the match ends.
/// - A player can decrypt their own running bag and their own peek result (mood).
/// - Each round, only the boolean "did the dragon wake" is made publicly decryptable.
/// - Ghost thieves (solo mode) move with on-chain encrypted randomness. Whether a ghost is still
///   inside is never decryptable; it is derived after the match from the revealed grabs
///   (a ghost inside always grabs at least 1 coin, a ghost that left grabs 0).
contract HushHoard is ZamaEthereumConfig {
    // ---------------------------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------------------------

    uint8 public constant MAX_SEATS = 4;
    uint8 public constant MAX_ROUNDS = 8;
    uint8 public constant SOLO_GHOSTS = 2;
    /// @notice A ghost still inside grabs 1 to GHOST_GRAB_RANGE coins each round (power of 2).
    ///         Solo worst case noise: 5 * 8 + 2 * 8 * 8 = 168, within euint8.
    uint8 public constant GHOST_GRAB_RANGE = 8;
    uint8 public constant MIN_GRAB = 1;
    uint8 public constant MAX_GRAB = 5;
    /// @notice Threshold = THRESHOLD_PER_SEAT * seats + random(0..THRESHOLD_SPREAD - 1).
    uint8 public constant THRESHOLD_PER_SEAT = 8;
    uint8 public constant THRESHOLD_SPREAD = 32;

    /// @notice Mood codes returned by a peek, from the remaining margin `threshold - noise`.
    uint8 public constant MOOD_CALM = 0; // margin >= 16
    uint8 public constant MOOD_STIRRING = 1; // 8 <= margin <= 15
    uint8 public constant MOOD_ABOUT_TO_WAKE = 2; // margin < 8

    // ---------------------------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------------------------

    enum Phase {
        Lobby,
        Acting,
        AwaitingRound,
        AwaitingFinal,
        Finished
    }

    enum Action {
        None,
        Grab,
        Peek,
        Flee
    }

    struct Seat {
        address player; // address(0) for a ghost
        bool isGhost;
        bool fled; // humans only, public
        bool peekUsed;
        Action action; // this round, public
        uint8 fledRound; // round in which the human fled (0 = never)
        euint8 bag; // running total, decryptable by the owner
        euint8 mood; // last peek result, decryptable by the owner
        ebool ghostInside; // ghosts only, decryptable by nobody
        euint8[8] grabs; // per-round grab, revealed only at the end
        Action[8] actions; // per-round public action history (humans)
        // Filled in by finalizeMatch from verified decryptions.
        uint8[8] clearGrabs;
        uint8 finalBag;
        bool escaped;
        bool winner;
    }

    struct Match {
        Phase phase;
        uint8 round;
        uint8 humanSeats;
        uint8 humansInside;
        uint8 toAct; // humans still to act this round
        bool solo;
        bool woke; // public, set once the waking round is verified
        uint8 wakeRound;
        uint8 clearThreshold; // revealed at the end
        uint8 topBag; // winning bag, 0 if the dragon won
        uint64 deadline; // end of the current acting window
        address host;
        euint8 threshold;
        euint8 noise;
        ebool wokeEnc; // this round's encrypted result
        Seat[] seats;
    }

    /// @notice Public summary of a match, for clients.
    struct MatchView {
        Phase phase;
        uint8 round;
        uint8 seatCount;
        uint8 humanSeats;
        uint8 humansInside;
        uint8 toAct;
        bool solo;
        bool woke;
        uint8 wakeRound;
        uint8 clearThreshold;
        uint8 topBag;
        uint64 deadline;
        address host;
        bytes32 wokeHandle;
    }

    // ---------------------------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------------------------

    /// @notice Seconds each round's acting window lasts before `forceResolve` is allowed.
    uint64 public immutable TURN_TIMEOUT;

    uint256 public matchCount;
    mapping(uint256 id => Match game) internal _matches;
    /// @dev seat index + 1, 0 = not seated.
    mapping(uint256 id => mapping(address player => uint8 seatPlusOne)) internal _seatOf;
    mapping(address player => uint256[] ids) internal _matchesOf;

    // ---------------------------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------------------------

    event MatchCreated(uint256 indexed id, address indexed host, bool solo);
    event PlayerJoined(uint256 indexed id, uint8 seat, address indexed player);
    event MatchStarted(uint256 indexed id, uint8 seats, uint64 deadline);
    event ActionSubmitted(uint256 indexed id, uint8 round, uint8 seat, Action action);
    event RoundPending(uint256 indexed id, uint8 round, bytes32 wokeHandle);
    event RoundResolved(uint256 indexed id, uint8 round, bool woke);
    event RoundStarted(uint256 indexed id, uint8 round, uint64 deadline);
    event MatchPending(uint256 indexed id, uint8 lastRound, bytes32[] handles);
    event MatchFinished(uint256 indexed id, bool woke, uint8 threshold, uint8 topBag, uint8 winnerMask);

    // ---------------------------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------------------------

    error UnknownMatch();
    error WrongPhase(Phase expected, Phase actual);
    error NotHost();
    error MatchFull();
    error AlreadySeated();
    error NotSeated();
    error AlreadyLeft();
    error AlreadyActed();
    error PeekAlreadyUsed();
    error DeadlineNotReached();
    error BadClearValues();

    constructor(uint64 turnTimeout_) {
        TURN_TIMEOUT = turnTimeout_;
    }

    // ---------------------------------------------------------------------------------------
    // Lobby
    // ---------------------------------------------------------------------------------------

    /// @notice Create and immediately start a solo match: you plus two ghost thieves.
    function createSolo() external returns (uint256 id) {
        id = _newMatch(true);
        Match storage m = _matches[id];
        for (uint8 i = 0; i < SOLO_GHOSTS; i++) {
            Seat storage g = m.seats.push();
            g.isGhost = true;
        }
        _start(id, m);
    }

    /// @notice Create a lobby for up to four human players. The creator takes seat 0.
    function createMatch() external returns (uint256 id) {
        id = _newMatch(false);
    }

    function join(uint256 id) external {
        Match storage m = _get(id);
        _requirePhase(m, Phase.Lobby);
        if (m.seats.length >= MAX_SEATS) revert MatchFull();
        _addHuman(id, m, msg.sender);
    }

    function start(uint256 id) external {
        Match storage m = _get(id);
        _requirePhase(m, Phase.Lobby);
        if (msg.sender != m.host) revert NotHost();
        _start(id, m);
    }

    // ---------------------------------------------------------------------------------------
    // Actions
    // ---------------------------------------------------------------------------------------

    /// @notice Take 1 to 5 coins. Any encrypted value is clamped into that range.
    function grab(uint256 id, externalEuint8 amount, bytes calldata inputProof) external {
        (Match storage m, Seat storage s, uint8 idx) = _actor(id);

        euint8 take = FHE.fromExternal(amount, inputProof);
        take = FHE.min(FHE.max(take, MIN_GRAB), MAX_GRAB);
        _addGrab(m, s, take);
        FHE.allow(s.bag, s.player);

        _recordAction(id, m, s, idx, Action.Grab);
    }

    /// @notice Take nothing and learn the dragon's mood after this round. Once per match.
    function peek(uint256 id) external {
        (Match storage m, Seat storage s, uint8 idx) = _actor(id);
        if (s.peekUsed) revert PeekAlreadyUsed();
        s.peekUsed = true;
        _recordAction(id, m, s, idx, Action.Peek);
    }

    /// @notice Leave the lair and keep your bag.
    function flee(uint256 id) external {
        (Match storage m, Seat storage s, uint8 idx) = _actor(id);
        _leave(m, s);
        _recordAction(id, m, s, idx, Action.Flee);
    }

    /// @notice After the acting window, treat every idle player as fled and resolve the round.
    function forceResolve(uint256 id) external {
        Match storage m = _get(id);
        _requirePhase(m, Phase.Acting);
        if (block.timestamp <= m.deadline) revert DeadlineNotReached();

        uint256 n = m.seats.length;
        for (uint8 i = 0; i < n; i++) {
            Seat storage s = m.seats[i];
            if (s.isGhost || s.fled || s.action != Action.None) continue;
            _leave(m, s);
            _recordAction(id, m, s, i, Action.Flee);
        }
    }

    // ---------------------------------------------------------------------------------------
    // Decryption callbacks (permissionless)
    // ---------------------------------------------------------------------------------------

    /// @notice Submit the publicly decrypted result of the current round, with its KMS proof.
    function finalizeRound(uint256 id, bool woke, bytes calldata decryptionProof) external {
        Match storage m = _get(id);
        // Replay protection: only the current round's handle is accepted, and only once.
        _requirePhase(m, Phase.AwaitingRound);

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(m.wokeEnc);
        FHE.checkSignatures(handles, abi.encode(woke), decryptionProof);

        emit RoundResolved(id, m.round, woke);

        if (woke) {
            m.woke = true;
            m.wakeRound = m.round;
            _enterFinal(id, m);
        } else if (m.round == MAX_ROUNDS || m.humansInside == 0) {
            _enterFinal(id, m);
        } else {
            _nextRound(id, m);
        }
    }

    /// @notice Submit the publicly decrypted threshold and every grab, in the order returned by
    ///         `revealHandles`, with the KMS proof. Computes bags, escapes and the winners.
    function finalizeMatch(uint256 id, uint8[] calldata clearValues, bytes calldata decryptionProof) external {
        Match storage m = _get(id);
        _requirePhase(m, Phase.AwaitingFinal);

        bytes32[] memory handles = _revealHandles(m);
        if (clearValues.length != handles.length) revert BadClearValues();

        // abi.encodePacked on a uint256[] pads every element to 32 bytes and omits the length,
        // which equals abi.encode(v0, v1, ...) for static values: the format the KMS signs.
        uint256[] memory words = new uint256[](clearValues.length);
        for (uint256 i = 0; i < clearValues.length; i++) {
            words[i] = clearValues[i];
        }
        FHE.checkSignatures(handles, abi.encodePacked(words), decryptionProof);

        m.phase = Phase.Finished;
        m.clearThreshold = clearValues[0];
        _settle(m, clearValues);

        emit MatchFinished(id, m.woke, m.clearThreshold, m.topBag, _winnerMask(m));
    }

    // ---------------------------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------------------------

    function getMatch(uint256 id) external view returns (MatchView memory v) {
        Match storage m = _get(id);
        v = MatchView({
            phase: m.phase,
            round: m.round,
            seatCount: uint8(m.seats.length),
            humanSeats: m.humanSeats,
            humansInside: m.humansInside,
            toAct: m.toAct,
            solo: m.solo,
            woke: m.woke,
            wakeRound: m.wakeRound,
            clearThreshold: m.clearThreshold,
            topBag: m.topBag,
            deadline: m.deadline,
            host: m.host,
            wokeHandle: FHE.toBytes32(m.wokeEnc)
        });
    }

    function getSeats(uint256 id) external view returns (Seat[] memory) {
        return _get(id).seats;
    }

    function getSeat(uint256 id, uint8 seat) external view returns (Seat memory) {
        return _get(id).seats[seat];
    }

    /// @notice Seat index of `player` in match `id`, or -1 if not seated.
    function seatOf(uint256 id, address player) external view returns (int8) {
        return int8(int256(uint256(_seatOf[id][player]))) - 1;
    }

    function matchesOf(address player) external view returns (uint256[] memory) {
        return _matchesOf[player];
    }

    /// @notice Handles to publicly decrypt for `finalizeMatch`, in the required order:
    ///         threshold, then for each seat, each played round in which a grab was recorded.
    function revealHandles(uint256 id) external view returns (bytes32[] memory) {
        Match storage m = _get(id);
        _requirePhase(m, Phase.AwaitingFinal);
        return _revealHandles(m);
    }

    function winnerMask(uint256 id) external view returns (uint8) {
        return _winnerMask(_get(id));
    }

    // ---------------------------------------------------------------------------------------
    // Internal: lifecycle
    // ---------------------------------------------------------------------------------------

    function _newMatch(bool solo) private returns (uint256 id) {
        id = ++matchCount;
        Match storage m = _matches[id];
        m.host = msg.sender;
        m.solo = solo;
        emit MatchCreated(id, msg.sender, solo);
        _addHuman(id, m, msg.sender);
    }

    function _addHuman(uint256 id, Match storage m, address player) private {
        if (_seatOf[id][player] != 0) revert AlreadySeated();
        uint8 idx = uint8(m.seats.length);
        Seat storage s = m.seats.push();
        s.player = player;
        m.humanSeats++;
        _seatOf[id][player] = idx + 1;
        _matchesOf[player].push(id);
        emit PlayerJoined(id, idx, player);
    }

    function _start(uint256 id, Match storage m) private {
        uint8 seatCount = uint8(m.seats.length);

        m.threshold = FHE.add(FHE.randEuint8(THRESHOLD_SPREAD), THRESHOLD_PER_SEAT * seatCount);
        FHE.allowThis(m.threshold);
        m.noise = FHE.asEuint8(0);
        FHE.allowThis(m.noise);

        euint8 zero = FHE.asEuint8(0);
        FHE.allowThis(zero);
        for (uint8 i = 0; i < seatCount; i++) {
            Seat storage s = m.seats[i];
            s.bag = zero;
            if (s.isGhost) {
                s.ghostInside = FHE.asEbool(true);
                FHE.allowThis(s.ghostInside);
            } else {
                FHE.allow(zero, s.player);
            }
        }

        m.humansInside = m.humanSeats;
        m.round = 1;
        m.toAct = m.humansInside;
        m.phase = Phase.Acting;
        m.deadline = uint64(block.timestamp) + TURN_TIMEOUT;
        emit MatchStarted(id, seatCount, m.deadline);
    }

    function _actor(uint256 id) private view returns (Match storage m, Seat storage s, uint8 idx) {
        m = _get(id);
        _requirePhase(m, Phase.Acting);
        uint8 pos = _seatOf[id][msg.sender];
        if (pos == 0) revert NotSeated();
        idx = pos - 1;
        s = m.seats[idx];
        if (s.fled) revert AlreadyLeft();
        if (s.action != Action.None) revert AlreadyActed();
    }

    function _leave(Match storage m, Seat storage s) private {
        s.fled = true;
        s.fledRound = m.round;
        m.humansInside--;
    }

    function _recordAction(uint256 id, Match storage m, Seat storage s, uint8 idx, Action action) private {
        s.action = action;
        s.actions[m.round - 1] = action;
        m.toAct--;
        emit ActionSubmitted(id, m.round, idx, action);
        if (m.toAct == 0) _resolveRound(id, m);
    }

    /// @dev Adds an encrypted grab to the seat's history, its bag and the shared noise.
    function _addGrab(Match storage m, Seat storage s, euint8 take) private {
        s.grabs[m.round - 1] = take;
        FHE.allowThis(take);
        s.bag = FHE.add(s.bag, take);
        FHE.allowThis(s.bag);
        m.noise = FHE.add(m.noise, take);
        FHE.allowThis(m.noise);
    }

    /// @dev Runs in the transaction of the last human to act. Moves the ghosts, computes moods
    ///      for this round's peekers, and requests public decryption of the wake check.
    function _resolveRound(uint256 id, Match storage m) private {
        uint256 n = m.seats.length;
        euint8 zero = FHE.asEuint8(0);

        for (uint256 i = 0; i < n; i++) {
            Seat storage g = m.seats[i];
            if (!g.isGhost) continue;
            // 1 in 8 chance to sneak out before grabbing; once out, out for good.
            ebool stays = FHE.ne(FHE.randEuint8(8), 0);
            g.ghostInside = FHE.and(g.ghostInside, stays);
            FHE.allowThis(g.ghostInside);
            euint8 take = FHE.select(g.ghostInside, FHE.add(FHE.randEuint8(GHOST_GRAB_RANGE), 1), zero);
            _addGrab(m, g, take);
        }

        ebool woke = FHE.ge(m.noise, m.threshold);
        FHE.allowThis(woke);
        FHE.makePubliclyDecryptable(woke);
        m.wokeEnc = woke;

        _computeMoods(m, woke, zero);

        m.phase = Phase.AwaitingRound;
        emit RoundPending(id, m.round, FHE.toBytes32(woke));
    }

    function _computeMoods(Match storage m, ebool woke, euint8 zero) private {
        uint256 n = m.seats.length;
        euint8 mood;
        bool computed;
        for (uint256 i = 0; i < n; i++) {
            Seat storage s = m.seats[i];
            if (s.isGhost || s.action != Action.Peek) continue;
            if (!computed) {
                // margin = threshold - noise, floored at 0 (the subtraction would wrap if woke).
                euint8 margin = FHE.select(woke, zero, FHE.sub(m.threshold, m.noise));
                mood = FHE.select(
                    FHE.ge(margin, 16),
                    FHE.asEuint8(MOOD_CALM),
                    FHE.select(FHE.ge(margin, 8), FHE.asEuint8(MOOD_STIRRING), FHE.asEuint8(MOOD_ABOUT_TO_WAKE))
                );
                FHE.allowThis(mood);
                computed = true;
            }
            s.mood = mood;
            FHE.allow(mood, s.player);
        }
    }

    function _nextRound(uint256 id, Match storage m) private {
        uint256 n = m.seats.length;
        for (uint256 i = 0; i < n; i++) {
            m.seats[i].action = Action.None;
        }
        m.round++;
        m.toAct = m.humansInside;
        m.phase = Phase.Acting;
        m.deadline = uint64(block.timestamp) + TURN_TIMEOUT;
        emit RoundStarted(id, m.round, m.deadline);
    }

    function _enterFinal(uint256 id, Match storage m) private {
        m.phase = Phase.AwaitingFinal;
        FHE.makePubliclyDecryptable(m.threshold);
        uint256 n = m.seats.length;
        for (uint256 i = 0; i < n; i++) {
            Seat storage s = m.seats[i];
            for (uint256 r = 0; r < m.round; r++) {
                if (FHE.isInitialized(s.grabs[r])) FHE.makePubliclyDecryptable(s.grabs[r]);
            }
        }
        emit MatchPending(id, m.round, _revealHandles(m));
    }

    /// @dev Bags, escapes and winners from the verified clear grabs.
    ///      Everyone still inside when the dragon wakes loses; otherwise everyone escapes.
    ///      The largest non-empty bag among those who escaped wins; ties share the win.
    function _settle(Match storage m, uint8[] calldata clearValues) private {
        uint256 k = 1;
        uint256 n = m.seats.length;
        uint8 lastRound = m.round;
        uint8 top;

        for (uint256 i = 0; i < n; i++) {
            Seat storage s = m.seats[i];
            uint8 total;
            for (uint256 r = 0; r < lastRound; r++) {
                if (!FHE.isInitialized(s.grabs[r])) continue;
                uint8 v = clearValues[k++];
                s.clearGrabs[r] = v;
                total += v;
            }
            s.finalBag = total;

            bool insideAtEnd = s.isGhost ? s.clearGrabs[lastRound - 1] > 0 : !s.fled;
            s.escaped = !(m.woke && insideAtEnd);
            if (s.escaped && total > top) top = total;
        }

        m.topBag = top;
        if (top == 0) return; // the dragon wins
        for (uint256 i = 0; i < n; i++) {
            Seat storage s = m.seats[i];
            if (s.escaped && s.finalBag == top) s.winner = true;
        }
    }

    // ---------------------------------------------------------------------------------------
    // Internal: helpers
    // ---------------------------------------------------------------------------------------

    function _revealHandles(Match storage m) private view returns (bytes32[] memory handles) {
        uint256 n = m.seats.length;
        uint256 count = 1;
        for (uint256 i = 0; i < n; i++) {
            for (uint256 r = 0; r < m.round; r++) {
                if (FHE.isInitialized(m.seats[i].grabs[r])) count++;
            }
        }
        handles = new bytes32[](count);
        handles[0] = FHE.toBytes32(m.threshold);
        uint256 k = 1;
        for (uint256 i = 0; i < n; i++) {
            for (uint256 r = 0; r < m.round; r++) {
                euint8 h = m.seats[i].grabs[r];
                if (FHE.isInitialized(h)) handles[k++] = FHE.toBytes32(h);
            }
        }
    }

    function _winnerMask(Match storage m) private view returns (uint8 mask) {
        uint256 n = m.seats.length;
        for (uint256 i = 0; i < n; i++) {
            if (m.seats[i].winner) mask |= uint8(1 << i);
        }
    }

    function _get(uint256 id) private view returns (Match storage m) {
        if (id == 0 || id > matchCount) revert UnknownMatch();
        m = _matches[id];
    }

    function _requirePhase(Match storage m, Phase expected) private view {
        if (m.phase != expected) revert WrongPhase(expected, m.phase);
    }
}
