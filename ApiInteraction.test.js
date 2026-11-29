const assert = require("assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { ethers } = require("hardhat");

const frontendJsPath = path.join(__dirname, "../../prizebond_frontend/js");
const abiPath = path.join(frontendJsPath, "abis");
const configPath = path.join(frontendJsPath, "contract-config.js");

const requiredApi = {
  UserRegistration: ["registerCustomer", "isCustomerRegistered", "getCustomer", "getTotalCustomers"],
  BondManagement: [
    "createPrizeBondsBatch",
    "setBondPriceInBdt",
    "buyBond",
    "sellBond",
    "claimPrize",
    "fundContract",
    "getActiveSeries",
    "getCustomerBonds",
    "getContractBalance",
  ],
  Lottery: ["triggerLottery", "getLotteryCategories", "getCategoryWinners", "getAllLotteries", "getLatestLottery"],
  Notification: ["sendLotteryAnnouncement", "getNotifications", "markAsRead", "getUnreadCount"],
};

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

function loadFrontendAbi(contractName) {
  return JSON.parse(fs.readFileSync(path.join(abiPath, `${contractName}.json`), "utf8"));
}

function loadFrontendConfig() {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${fs.readFileSync(configPath, "utf8")}; this.CONTRACT_ADDRESSES = CONTRACT_ADDRESSES;`, context);
  return context.CONTRACT_ADDRESSES;
}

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

describe("Blockchain Interaction Testing", function () {
  let deployer;
  let customer1;
  let customer2;
  let api;
  let deployed;

  beforeEach(async function () {
    [deployer, customer1, customer2] = await ethers.getSigners();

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

    deployed = {
      UserRegistration: userContract,
      BondManagement: bondContract,
      Notification: notificationContract,
      Lottery: lotteryContract,
    };

    api = {};
    for (const contractName of Object.keys(requiredApi)) {
      api[contractName] = new ethers.Contract(
        deployed[contractName].address,
        loadFrontendAbi(contractName),
        deployer
      );
    }
  });

  it("validates frontend contract addresses and ABI methods", async function () {
    const addresses = loadFrontendConfig();

    for (const contractName of Object.keys(requiredApi)) {
      assert.strictEqual(
        ethers.utils.isAddress(addresses[contractName]),
        true,
        `${contractName} address must be valid`
      );

      const abiFunctionNames = loadFrontendAbi(contractName)
        .filter((item) => item.type === "function")
        .map((item) => item.name);

      for (const functionName of requiredApi[contractName]) {
        assert(
          abiFunctionNames.includes(functionName),
          `${contractName} ABI must expose ${functionName}`
        );
      }
    }
  });

  it("performs read-only blockchain calls through frontend ABIs", async function () {
    assert.strictEqual(await api.UserRegistration.isCustomerRegistered(customer1.address), false);
    assert.strictEqual((await api.UserRegistration.getTotalCustomers()).toString(), "0");
    assert.strictEqual((await api.BondManagement.getTotalSeries()).toString(), "0");
    assert.strictEqual((await api.BondManagement.getContractBalance()).toString(), "0");
    assert.strictEqual((await api.Lottery.getLatestLottery()).toString(), "0");
    assert.strictEqual((await api.Notification.getUnreadCount(customer1.address)).toString(), "0");
  });

  it("performs write blockchain transactions and verifies state changes", async function () {
    await api.UserRegistration
      .connect(customer1)
      .registerCustomer("API Customer", identityHash("1234567890"));

    assert.strictEqual(await api.UserRegistration.isCustomerRegistered(customer1.address), true);
    assert.strictEqual((await api.UserRegistration.getCustomer(customer1.address)).name, "API Customer");
    assert.strictEqual((await api.UserRegistration.getCustomer(customer1.address)).nidOrBcHash, identityHash("1234567890"));

    await api.BondManagement.createPrizeBondsBatch(2, 0, 1);
    const series = await api.BondManagement.bondSeries(1);

    await api.BondManagement.connect(customer1).buyBond(1, 1, { value: series.price });

    const customerBonds = await api.BondManagement.getCustomerBonds(customer1.address);
    assert.deepStrictEqual(customerBonds.map((bond) => bond.toString()), ["1000"]);

    await api.Notification.sendLotteryAnnouncement([customer1.address], 1);
    assert.strictEqual((await api.Notification.getUnreadCount(customer1.address)).toString(), "1");

    await api.Notification.connect(customer1).markAsRead(0);
    assert.strictEqual((await api.Notification.getUnreadCount(customer1.address)).toString(), "0");
  });

  it("returns expected errors for invalid blockchain requests", async function () {
    await assertReverts(
      api.UserRegistration.connect(customer1).registerCustomer("Bad NID", ethers.constants.HashZero),
      "NID or BC hash required"
    );

    await api.BondManagement.createPrizeBondsBatch(1, 0, 1);
    const series = await api.BondManagement.bondSeries(1);

    await assertReverts(
      api.BondManagement.connect(customer1).buyBond(1, 1, { value: series.price.sub(1) }),
      "Incorrect payment"
    );

    await assertReverts(
      api.BondManagement.connect(customer2).sellBond(1000, 1),
      "Not bond owner"
    );

    await assertReverts(
      api.Lottery.triggerLottery([1], [1, 1]),
      "Arrays length mismatch"
    );
  });

  it("completes an end-to-end frontend-facing API workflow", async function () {
    for (let start = 0; start < 84; start += 12) {
      await api.BondManagement.createPrizeBondsBatch(3, start, Math.min(12, 84 - start));
    }

    const series = await api.BondManagement.bondSeries(1);
    await api.BondManagement.connect(customer1).buyBond(1, 1, { value: series.price });
    await api.BondManagement.fundContract({ value: ethers.utils.parseEther("0.01") });

    const prize = ethers.utils.parseEther("0.000001");
    await api.Lottery.triggerLottery([prize], [1]);

    const latestLottery = await api.Lottery.getLatestLottery();
    const [names, prizeAmounts, numberOfWinners] = await api.Lottery.getLotteryCategories(latestLottery);
    const winners = await api.Lottery.getCategoryWinners(latestLottery, 0);

    assert.strictEqual(latestLottery.toString(), "1");
    assert.strictEqual(names[0], "First Prize");
    assert.strictEqual(prizeAmounts[0].toString(), prize.toString());
    assert.strictEqual(numberOfWinners[0].toString(), "1");
    assert.strictEqual(winners.length, 1);

    await api.BondManagement.connect(customer1).claimPrize(winners[0], 1);
    const winningBond = await api.BondManagement.getBond(winners[0], 1);
    assert.strictEqual(winningBond.prizeClaimed, true);
    assert.strictEqual(winningBond.taxAmount.toString(), prize.mul(20).div(100).toString());
    assert.strictEqual(winningBond.netPrizeAmount.toString(), prize.mul(80).div(100).toString());
  });
});
