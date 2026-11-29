const { ethers } = require("hardhat");

function pad(value, length) {
  return String(value).padEnd(length, " ");
}

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

describe("Transaction Speed Report", function () {
  it("prints confirmation latency for core operations", async function () {
    const [deployer, customer1, customer2] = await ethers.getSigners();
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

    const Lottery = await ethers.getContractFactory("Lottery");
    const lotteryContract = await Lottery.deploy(bondContract.address, notificationContract.address);
    await lotteryContract.deployed();

    async function record(operation, txPromiseFactory) {
      const startedAt = process.hrtime.bigint();
      const tx = await txPromiseFactory();
      const submittedAt = process.hrtime.bigint();
      await tx.wait();
      const confirmedAt = process.hrtime.bigint();

      const submissionMs = Number(submittedAt - startedAt) / 1_000_000;
      const confirmationMs = Number(confirmedAt - submittedAt) / 1_000_000;
      const totalMs = Number(confirmedAt - startedAt) / 1_000_000;

      rows.push({
        operation,
        submissionMs: submissionMs.toFixed(3),
        confirmationMs: confirmationMs.toFixed(3),
        totalMs: totalMs.toFixed(3),
      });
    }

    await record("Customer registration", () =>
      userContract.connect(customer1).registerCustomer("John Doe", identityHash("1234567890"))
    );

    await record("Create 12 prize bond series", () =>
      bondContract.createPrizeBondsBatch(5, 0, 12)
    );

    await record("Create remaining 72 series", () =>
      bondContract.createPrizeBondsBatch(5, 12, 72)
    );

    await record("Update bond price", () =>
      bondContract.setBondPriceInBdt(200)
    );

    const series1 = await bondContract.bondSeries(1);
    const series2 = await bondContract.bondSeries(2);

    await record("Buy 1 bond", () =>
      bondContract.connect(customer1).buyBond(1, 1, { value: series1.price })
    );

    await record("Buy 3 bonds", () =>
      bondContract.connect(customer1).buyBond(1, 3, { value: series1.price.mul(3) })
    );

    await record("Buy bond for resale", () =>
      bondContract.connect(customer2).buyBond(2, 1, { value: series2.price })
    );

    await record("Sell 1 bond", () =>
      bondContract.connect(customer2).sellBond(1000, 2)
    );

    await record("Fund bond contract", () =>
      bondContract.fundContract({ value: ethers.utils.parseEther("0.01") })
    );

    await record("Trigger lottery", () =>
      lotteryContract.triggerLottery([ethers.utils.parseEther("0.000001")], [1])
    );

    const winners = await lotteryContract.getCategoryWinners(1, 0);

    await record("Claim prize", () =>
      bondContract.connect(customer1).claimPrize(winners[0], 1)
    );

    await record("Send lottery announcement", () =>
      notificationContract.sendLotteryAnnouncement([customer1.address, customer2.address], 1)
    );

    await record("Mark notification as read", () =>
      notificationContract.connect(customer1).markAsRead(1)
    );

    console.log("\nTransaction Speed Report");
    console.log("Environment: local Hardhat blockchain");
    console.log(
      `${pad("Operation", 31)} ${pad("Submit Time", 15)} ${pad("Confirm Time", 15)} Total Time`
    );
    console.log("-".repeat(82));

    for (const row of rows) {
      console.log(
        `${pad(row.operation, 31)} ${pad(`${row.submissionMs} ms`, 15)} ${pad(`${row.confirmationMs} ms`, 15)} ${row.totalMs} ms`
      );
    }
  });
});
