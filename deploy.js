const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function writeFrontendArtifacts(addresses) {
  const frontendRoots = [
    path.join(__dirname, "../../prizebond_frontend"),
    path.join(__dirname, "../../prizebond_frontend/prizebond_frontend"),
  ];
  const contracts = ["UserRegistration", "BondManagement", "Lottery", "Notification"];

  for (const frontendPath of frontendRoots) {
    const jsPath = path.join(frontendPath, "js");
    const abisPath = path.join(jsPath, "abis");

    fs.mkdirSync(abisPath, { recursive: true });
    fs.writeFileSync(
      path.join(jsPath, "contract-config.js"),
      `const CONTRACT_ADDRESSES = ${JSON.stringify(addresses, null, 2)};\n`
    );

    for (const contractName of contracts) {
      const artifactPath = path.join(
        __dirname,
        `../artifacts/contracts/${contractName}.sol/${contractName}.json`
      );
      const artifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
      fs.writeFileSync(
        path.join(abisPath, `${contractName}.json`),
        JSON.stringify(artifact.abi, null, 2)
      );
    }

    console.log(`Frontend artifacts written to ${frontendPath}`);
  }
}

async function main() {
  console.log("Deploying contracts...");

  const UserRegistration = await hre.ethers.getContractFactory("UserRegistration");
  const userRegContract = await UserRegistration.deploy();
  await userRegContract.deployed();
  console.log("UserRegistration deployed to:", userRegContract.address);

  const BondManagement = await hre.ethers.getContractFactory("BondManagement");
  const bondContract = await BondManagement.deploy();
  await bondContract.deployed();
  console.log("BondManagement deployed to:", bondContract.address);

  const Notification = await hre.ethers.getContractFactory("Notification");
  const notificationContract = await Notification.deploy();
  await notificationContract.deployed();
  console.log("Notification deployed to:", notificationContract.address);

  const Lottery = await hre.ethers.getContractFactory("Lottery");
  const lotteryContract = await Lottery.deploy(
    bondContract.address,
    notificationContract.address
  );
  await lotteryContract.deployed();
  console.log("Lottery deployed to:", lotteryContract.address);

  const addresses = {
    UserRegistration: userRegContract.address,
    BondManagement: bondContract.address,
    Lottery: lotteryContract.address,
    Notification: notificationContract.address,
  };

  await writeFrontendArtifacts(addresses);

  console.log("Deployment complete.");
  console.log("Contract addresses:");
  console.log(JSON.stringify(addresses, null, 2));
  console.log("Next steps:");
  console.log("1. cd ../prizebond_frontend");
  console.log("2. Start a static server, for example: npx http-server -p 8080");
  console.log("3. Open http://localhost:8080");
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
