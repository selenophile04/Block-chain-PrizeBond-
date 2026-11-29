const { ethers } = require("hardhat");

function pad(value, length) {
  return String(value).padEnd(length, " ");
}

function toSeconds(startedAt, finishedAt) {
  return Number(finishedAt - startedAt) / 1_000_000_000;
}

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

describe("Throughput Report", function () {
  it("prints transaction throughput for repeated core operations", async function () {
    this.timeout(180000);

    const signers = await ethers.getSigners();
    const [deployer, ...customers] = signers;
    const rows = [];

    const UserRegistration = await ethers.getContractFactory("UserRegistration");
    const userContract = await UserRegistration.deploy();
    await userContract.deployed();

    const BondManagement = await ethers.getContractFactory("BondManagement");
    const bondContract = await BondManagement.deploy();
    await bondContract.deployed();

    const Notification = await ethers.getContractFactory("Notification");
    const notificationContract = await Notification.deploy();
    await notificationContract.deployed();

    async function recordBatch(operation, txFactories) {
      let success = 0;
      let failed = 0;
      const startedAt = process.hrtime.bigint();

      for (const txFactory of txFactories) {
        try {
          const tx = await txFactory();
          await tx.wait();
          success++;
        } catch (error) {
          failed++;
        }
      }

      const finishedAt = process.hrtime.bigint();
      const seconds = toSeconds(startedAt, finishedAt);

      rows.push({
        operation,
        attempted: txFactories.length,
        success,
        failed,
        seconds: seconds.toFixed(3),
        tps: (success / seconds).toFixed(3),
      });
    }

    await recordBatch(
      "Customer registration",
      customers.slice(0, 15).map((customer, index) => () =>
        userContract
          .connect(customer)
          .registerCustomer(`Customer ${index + 1}`, identityHash(String(1000000000 + index)))
      )
    );

    await recordBatch(
      "Create prize bond batches",
      [
        () => bondContract.createPrizeBondsBatch(20, 0, 12),
        () => bondContract.createPrizeBondsBatch(20, 12, 12),
        () => bondContract.createPrizeBondsBatch(20, 24, 12),
        () => bondContract.createPrizeBondsBatch(20, 36, 12),
        () => bondContract.createPrizeBondsBatch(20, 48, 12),
        () => bondContract.createPrizeBondsBatch(20, 60, 12),
        () => bondContract.createPrizeBondsBatch(20, 72, 12),
      ]
    );

    const series1 = await bondContract.bondSeries(1);

    await recordBatch(
      "Buy bond transactions",
      customers.slice(0, 15).map((customer) => () =>
        bondContract.connect(customer).buyBond(1, 1, { value: series1.price })
      )
    );

    await recordBatch(
      "Notification writes",
      customers.slice(0, 15).map((customer, index) => () =>
        notificationContract.sendLotteryAnnouncement([customer.address], index + 1)
      )
    );

    await recordBatch(
      "Mark notification read",
      customers.slice(0, 15).map((customer) => () =>
        notificationContract.connect(customer).markAsRead(0)
      )
    );

    console.log("\nThroughput Report");
    console.log("Environment: local Hardhat blockchain");
    console.log("TPS = successful transactions / total elapsed seconds");
    console.log(
      `${pad("Operation", 28)} ${pad("Attempted", 10)} ${pad("Success", 9)} ${pad("Failed", 8)} ${pad("Seconds", 10)} TPS`
    );
    console.log("-".repeat(80));

    for (const row of rows) {
      console.log(
        `${pad(row.operation, 28)} ${pad(row.attempted, 10)} ${pad(row.success, 9)} ${pad(row.failed, 8)} ${pad(row.seconds, 10)} ${row.tps}`
      );
    }
  });
});
