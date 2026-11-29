const assert = require("assert");
const { ethers } = require("hardhat");

async function assertReverts(promise, message) {
  try {
    await promise;
  } catch (error) {
    assert(
      error.message.includes(message),
      `Expected revert message "${message}", got "${error.message}"`
    );
    return;
  }

  assert.fail(`Expected transaction to revert with "${message}"`);
}

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

describe("Prize Bond System", function () {
  let adminContract;
  let userContract;
  let bondContract;
  let lotteryContract;
  let notificationContract;
  let systemContract;
  let deployer;
  let admin1;
  let customer1;
  let customer2;

  beforeEach(async function () {
    [deployer, admin1, customer1, customer2] = await ethers.getSigners();

    const AdminManagement = await ethers.getContractFactory("AdminManagement");
    adminContract = await AdminManagement.deploy();
    await adminContract.deployed();

    const UserRegistration = await ethers.getContractFactory("UserRegistration");
    userContract = await UserRegistration.deploy();
    await userContract.deployed();

    const BondManagement = await ethers.getContractFactory("BondManagement");
    bondContract = await BondManagement.deploy();
    await bondContract.deployed();

    const Notification = await ethers.getContractFactory("Notification");
    notificationContract = await Notification.deploy();
    await notificationContract.deployed();

    const Lottery = await ethers.getContractFactory("Lottery");
    lotteryContract = await Lottery.deploy(bondContract.address, notificationContract.address);
    await lotteryContract.deployed();

    const PrizeBondSystem = await ethers.getContractFactory("PrizeBondSystem");
    systemContract = await PrizeBondSystem.deploy(adminContract.address, bondContract.address);
    await systemContract.deployed();
  });

  describe("AdminManagement", function () {
    it("sets the deployer as the first admin", async function () {
      assert.strictEqual(await adminContract.isAdmin(deployer.address), true);
      assert.strictEqual(await adminContract.isDeployer(deployer.address), true);
    });

    it("allows an admin to add another admin", async function () {
      await adminContract.addAdmin(admin1.address);
      assert.strictEqual(await adminContract.isAdmin(admin1.address), true);
    });

    it("rejects unauthorized and invalid admin creation", async function () {
      await assertReverts(
        adminContract.connect(customer1).addAdmin(customer2.address),
        "Only admin allowed"
      );

      await assertReverts(
        adminContract.addAdmin(ethers.constants.AddressZero),
        "Invalid address"
      );
    });
  });

  describe("UserRegistration", function () {
    it("registers a new customer", async function () {
      const nidHash = identityHash("1234567890");
      await userContract.connect(customer1).registerCustomer("John Doe", nidHash);

      assert.strictEqual(await userContract.isCustomerRegistered(customer1.address), true);
      assert.strictEqual((await userContract.getCustomer(customer1.address)).name, "John Doe");
      assert.strictEqual((await userContract.getCustomer(customer1.address)).nidOrBcHash, nidHash);
    });

    it("rejects duplicate wallet and duplicate NID/BC registration", async function () {
      await userContract.connect(customer1).registerCustomer("John Doe", identityHash("1234567890"));

      await assertReverts(
        userContract.connect(customer1).registerCustomer("John Again", identityHash("12345678901234567")),
        "Already registered"
      );

      await assertReverts(
        userContract.connect(customer2).registerCustomer("Jane Doe", identityHash("1234567890")),
        "NID or BC already registered"
      );
    });

    it("rejects invalid customer registration input", async function () {
      await assertReverts(
        userContract.connect(customer1).registerCustomer("", identityHash("1234567890")),
        "Name required"
      );

      await assertReverts(
        userContract.connect(customer1).registerCustomer("John Doe", ethers.constants.HashZero),
        "NID or BC hash required"
      );
    });
  });

  describe("BondManagement", function () {
    beforeEach(async function () {
      for (let start = 0; start < 84; start += 12) {
        await bondContract.createPrizeBondsBatch(3, start, Math.min(12, 84 - start));
      }
    });

    it("creates the fixed 84 prize bond series at the current bond price", async function () {
      const series = await bondContract.bondSeries(1);
      const names = await bondContract.getFixedSeriesNames();

      assert.strictEqual(names.length, 84);
      assert.strictEqual(names[0], "AA");
      assert.strictEqual(names[1], "BB");
      assert.strictEqual(names[25], "ZZ");
      assert.strictEqual(names[26], "AB");
      assert.strictEqual(series.name, "AA");
      assert.strictEqual(series.totalAmount.toString(), "3");
      assert.strictEqual(series.soldAmount.toString(), "0");
      assert.strictEqual((await bondContract.getTotalSeries()).toString(), "84");
      assert.strictEqual((await bondContract.getTotalBondsRemaining()).toString(), (84 * 3).toString());
    });

    it("tops up existing fixed series instead of creating duplicate names", async function () {
      for (let start = 0; start < 84; start += 12) {
        await bondContract.createPrizeBondsBatch(2, start, Math.min(12, 84 - start));
      }

      const series = await bondContract.bondSeries(1);

      assert.strictEqual((await bondContract.getTotalSeries()).toString(), "84");
      assert.strictEqual(series.totalAmount.toString(), "5");
      assert.strictEqual((await bondContract.getTotalBondsRemaining()).toString(), (84 * 5).toString());
    });

    it("allows the deployer to change the bond price", async function () {
      await bondContract.setBondPriceInBdt(200);

      assert.strictEqual((await bondContract.bondPriceInBdt()).toString(), "200");
      assert.strictEqual(
        (await bondContract.bondSeries(1)).price.toString(),
        (await bondContract.bondSeries(2)).price.toString()
      );
    });

    it("allows the deployer to enable or disable the two-month lottery hold rule", async function () {
      assert.strictEqual(await bondContract.enforceLotteryHoldPeriod(), false);

      await bondContract.setLotteryHoldPeriodEnforced(true);
      assert.strictEqual(await bondContract.enforceLotteryHoldPeriod(), true);

      await bondContract.setLotteryHoldPeriodEnforced(false);
      assert.strictEqual(await bondContract.enforceLotteryHoldPeriod(), false);

      await assertReverts(
        bondContract.connect(customer1).setLotteryHoldPeriodEnforced(true),
        "Only deployer"
      );
    });

    it("rejects restricted bond management actions from non-deployers", async function () {
      await assertReverts(
        bondContract.connect(customer1).createPrizeBondsBatch(1, 0, 1),
        "Only deployer"
      );

      await assertReverts(
        bondContract.connect(customer1).setBondPriceInBdt(200),
        "Only deployer"
      );

      await assertReverts(
        bondContract.connect(customer1).fundContract({ value: ethers.utils.parseEther("0.01") }),
        "Only deployer"
      );
    });

    it("allows a customer to buy and sell bonds", async function () {
      const series = await bondContract.bondSeries(1);

      await bondContract.connect(customer1).buyBond(1, 2, {
        value: series.price.mul(2),
      });

      const customerBonds = await bondContract.getCustomerBonds(customer1.address);
      const customerSeries = await bondContract.getCustomerBondSeries(customer1.address);
      assert.deepStrictEqual(customerBonds.map((id) => id.toString()), ["1000", "1001"]);
      assert.deepStrictEqual(customerSeries.map((id) => id.toString()), ["1", "1"]);

      const firstBond = await bondContract.bonds(1000, 1);
      assert.strictEqual(firstBond.owner, customer1.address);
      assert.strictEqual(firstBond.isActive, true);

      await bondContract.connect(customer1).sellBond(1000, 1);
      const soldBond = await bondContract.bonds(1000, 1);
      assert.strictEqual(soldBond.isActive, false);
    });

    it("rejects invalid bond purchases and unauthorized sales", async function () {
      const series = await bondContract.bondSeries(1);

      await assertReverts(
        bondContract.connect(customer1).buyBond(1, 0, { value: 0 }),
        "Quantity must be > 0"
      );

      await assertReverts(
        bondContract.connect(customer1).buyBond(1, 4, { value: series.price.mul(4) }),
        "Not enough bonds available"
      );

      await assertReverts(
        bondContract.connect(customer1).buyBond(1, 1, { value: series.price.sub(1) }),
        "Incorrect payment"
      );

      await bondContract.connect(customer1).buyBond(1, 1, { value: series.price });

      await assertReverts(
        bondContract.connect(customer2).sellBond(1000, 1),
        "Not bond owner"
      );

      await bondContract.connect(customer1).sellBond(1000, 1);

      await assertReverts(
        bondContract.connect(customer1).sellBond(1000, 1),
        "Bond not active"
      );
    });

    it("rejects prize claims when there is no prize", async function () {
      const series = await bondContract.bondSeries(1);
      await bondContract.connect(customer1).buyBond(1, 1, { value: series.price });

      await assertReverts(
        bondContract.connect(customer1).claimPrize(1000, 1),
        "No prize to claim"
      );
    });

    it("uses the same bond numbers across different series", async function () {
      const aa = await bondContract.bondSeries(1);
      const dd = await bondContract.bondSeries(4);

      await bondContract.connect(customer1).buyBond(1, 1, { value: aa.price });
      await bondContract.connect(customer2).buyBond(4, 1, { value: dd.price });

      const aaBond = await bondContract.bonds(1000, 1);
      const ddBond = await bondContract.bonds(1000, 4);
      const activeNumbers = await bondContract.getAllActiveBonds();

      assert.strictEqual(aaBond.owner, customer1.address);
      assert.strictEqual(ddBond.owner, customer2.address);
      assert.deepStrictEqual(activeNumbers.map((id) => id.toString()), ["1000"]);
    });
  });

  describe("Lottery", function () {
    beforeEach(async function () {
      for (let start = 0; start < 84; start += 12) {
        await bondContract.createPrizeBondsBatch(3, start, Math.min(12, 84 - start));
      }
      const aa = await bondContract.bondSeries(1);
      const dd = await bondContract.bondSeries(4);

      await bondContract.connect(customer1).buyBond(1, 3, { value: aa.price.mul(3) });
      await bondContract.connect(customer2).buyBond(4, 3, { value: dd.price.mul(3) });
    });

    it("allows the deployer to trigger a lottery and assign prizes", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await lotteryContract.triggerLottery([prize], [1]);

      const lottery = await lotteryContract.lotteries(1);
      const winners = await lotteryContract.getCategoryWinners(1, 0);
      const winningBond = await bondContract.bonds(winners[0], 1);
      const sameNumberDifferentSeries = await bondContract.bonds(winners[0], 4);
      const expectedTax = prize.mul(20).div(100);
      const expectedNetPrize = prize.sub(expectedTax);

      assert.strictEqual(lottery.id.toString(), "1");
      assert.strictEqual(winners.length, 1);
      assert.strictEqual(winningBond.prizeAmount.toString(), prize.toString());
      assert.strictEqual(winningBond.taxAmount.toString(), expectedTax.toString());
      assert.strictEqual(winningBond.netPrizeAmount.toString(), expectedNetPrize.toString());
      assert.strictEqual(sameNumberDifferentSeries.prizeAmount.toString(), prize.toString());
      assert.strictEqual(sameNumberDifferentSeries.taxAmount.toString(), expectedTax.toString());
      assert.strictEqual(sameNumberDifferentSeries.netPrizeAmount.toString(), expectedNetPrize.toString());
    });

    it("allows multiple prize categories when enough unique bond numbers exist", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await lotteryContract.triggerLottery([prize, prize, prize], [1, 1, 1]);

      const first = await lotteryContract.getCategoryWinners(1, 0);
      const second = await lotteryContract.getCategoryWinners(1, 1);
      const third = await lotteryContract.getCategoryWinners(1, 2);
      const picked = [first[0].toString(), second[0].toString(), third[0].toString()];

      assert.strictEqual(new Set(picked).size, 3);
    });

    it("exposes lottery categories and marks prize distribution", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await lotteryContract.triggerLottery([prize], [1]);
      const [names, prizeAmounts, numberOfWinners] = await lotteryContract.getLotteryCategories(1);

      assert.strictEqual((await lotteryContract.getLatestLottery()).toString(), "1");
      assert.deepStrictEqual((await lotteryContract.getAllLotteries()).map((id) => id.toString()), ["1"]);
      assert.strictEqual(names[0], "First Prize");
      assert.strictEqual(prizeAmounts[0].toString(), prize.toString());
      assert.strictEqual(numberOfWinners[0].toString(), "1");

      await lotteryContract.distributePrizes(1);
      assert.strictEqual(await lotteryContract.isPrizeDistributed(1), true);
    });

    it("allows a winning customer to claim once and blocks selling the winning bond", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await lotteryContract.triggerLottery([prize], [1]);
      const winners = await lotteryContract.getCategoryWinners(1, 0);
      const winningBondNumber = winners[0];

      await assertReverts(
        bondContract.connect(customer1).sellBond(winningBondNumber, 1),
        "Cannot sell winning bond"
      );

      const expectedTax = prize.mul(20).div(100);
      const expectedNetPrize = prize.sub(expectedTax);
      const beforeBalance = await ethers.provider.getBalance(customer1.address);
      const claimTx = await bondContract.connect(customer1).claimPrize(winningBondNumber, 1);
      const claimReceipt = await claimTx.wait();
      const gasCost = claimReceipt.gasUsed.mul(claimReceipt.effectiveGasPrice || claimTx.gasPrice);
      const afterBalance = await ethers.provider.getBalance(customer1.address);

      assert.strictEqual(
        afterBalance.toString(),
        beforeBalance.add(expectedNetPrize).sub(gasCost).toString()
      );

      await assertReverts(
        bondContract.connect(customer1).claimPrize(winningBondNumber, 1),
        "Prize already claimed"
      );
    });

    it("can enforce a two-month hold period before bonds enter the lottery", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await bondContract.setLotteryHoldPeriodEnforced(true);
      assert.deepStrictEqual((await bondContract.getAllActiveBonds()).map((id) => id.toString()), []);

      await assertReverts(
        lotteryContract.triggerLottery([prize], [1]),
        "Not enough bonds"
      );

      await ethers.provider.send("evm_increaseTime", [60 * 24 * 60 * 60]);
      await ethers.provider.send("evm_mine");

      const eligibleBonds = await bondContract.getAllActiveBonds();
      assert(eligibleBonds.length > 0, "Expected bonds to become lottery eligible after two months");

      await lotteryContract.triggerLottery([prize], [1]);
      assert.strictEqual((await lotteryContract.getLatestLottery()).toString(), "1");
    });

    it("rejects more winning numbers than active unique bond numbers", async function () {
      const prize = ethers.utils.parseEther("0.000001");

      await assertReverts(
        lotteryContract.triggerLottery([prize, prize], [2, 2]),
        "Not enough bonds"
      );
    });

    it("rejects lottery triggers from non-deployers", async function () {
      await assertReverts(
        lotteryContract.connect(admin1).triggerLottery([1], [1]),
        "Only deployer"
      );
    });

    it("rejects invalid lottery configuration and insufficient prize balance", async function () {
      await assertReverts(
        lotteryContract.triggerLottery([1], [1, 1]),
        "Arrays length mismatch"
      );

      await assertReverts(
        lotteryContract.triggerLottery([], []),
        "At least one category required"
      );

      await assertReverts(
        lotteryContract.triggerLottery([ethers.utils.parseEther("1")], [1]),
        "Insufficient contract balance for prizes"
      );
    });
  });

  describe("Notification", function () {
    it("sends lottery announcements and marks messages as read", async function () {
      await notificationContract.sendLotteryAnnouncement([customer1.address, customer2.address], 7);

      let notifications = await notificationContract.getNotifications(customer1.address);
      assert.strictEqual(notifications.length, 1);
      assert.strictEqual(notifications[0].isRead, false);
      assert.strictEqual((await notificationContract.getUnreadCount(customer1.address)).toString(), "1");

      await notificationContract.connect(customer1).markAsRead(0);

      notifications = await notificationContract.getNotifications(customer1.address);
      assert.strictEqual(notifications[0].isRead, true);
      assert.strictEqual((await notificationContract.getUnreadCount(customer1.address)).toString(), "0");
    });

    it("rejects marking an unavailable notification as read", async function () {
      await assertReverts(
        notificationContract.connect(customer1).markAsRead(0),
        "Invalid index"
      );
    });
  });

  describe("PrizeBondSystem", function () {
    it("accepts deployer funding", async function () {
      await systemContract.fundContract({ value: ethers.utils.parseEther("0.01") });
      assert.strictEqual(
        (await systemContract.getBalance()).toString(),
        ethers.utils.parseEther("0.01").toString()
      );
    });
  });
});
