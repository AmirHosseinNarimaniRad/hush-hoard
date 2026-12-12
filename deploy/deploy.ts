import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

// Seconds each round's acting window lasts before anyone may call forceResolve.
const TURN_TIMEOUT = Number(process.env.TURN_TIMEOUT ?? 180);

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployed = await deploy("HushHoard", {
    from: deployer,
    args: [TURN_TIMEOUT],
    log: true,
  });

  console.log(`HushHoard contract: `, deployed.address);
};
export default func;
func.id = "deploy_hushHoard"; // id required to prevent reexecution
func.tags = ["HushHoard"];
