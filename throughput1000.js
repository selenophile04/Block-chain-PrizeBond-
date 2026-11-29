const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const ATTEMPTS = Number(process.env.ATTEMPTS || 1000);

function format(value, digits = 6) {
  return Number(value).toFixed(digits);
}

function secondsBetween(startedAt, finishedAt) {
  return Number(finishedAt - startedAt) / 1_000_000_000;
}

function msBetween(startedAt, finishedAt) {
  return Number(finishedAt - startedAt) / 1_000_000;
}

async function createFundedWallets(count) {
  const wallets = [];
  const balance = ethers.utils.parseEther("1");
  const balanceHex = ethers.utils.hexStripZeros(balance.toHexString());

  for (let i = 0; i < count; i++) {
    const wallet = ethers.Wallet.createRandom().connect(ethers.provider);
    await ethers.provider.send("hardhat_setBalance", [wallet.address, balanceHex]);
    wallets.push(wallet);
  }

  return wallets;
}

async function deployBondContract() {
  const BondManagement = await ethers.getContractFactory("BondManagement");
  const bondContract = await BondManagement.deploy();
  await bondContract.deployed();
  return bondContract;
}

async function setupBondSupply(bondContract, amountPerSeries) {
  for (let start = 0; start < 84; start += 12) {
    const tx = await bondContract.createPrizeBondsBatch(
      amountPerSeries,
      start,
      Math.min(12, 84 - start)
    );
    await tx.wait();
  }
}

function makeThroughputSvg(result) {
  const width = 900;
  const height = 560;
  const maxValue = Math.max(result.success, result.failed, 1);
  const successHeight = (result.success / maxValue) * 280;
  const failedHeight = (result.failed / maxValue) * 280;
  const successY = 410 - successHeight;
  const failedY = 410 - failedHeight;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  <rect width="100%" height="100%" fill="#f8fafc" />
  <rect x="32" y="28" width="836" height="504" rx="18" fill="#ffffff" />
  <text x="450" y="72" text-anchor="middle" font-size="28" font-weight="700" fill="#0f172a">${result.attempts} Attempt Buy Bond Throughput</text>
  <text x="450" y="103" text-anchor="middle" font-size="15" fill="#64748b">Local Hardhat blockchain benchmark</text>

  <line x1="130" y1="410" x2="520" y2="410" stroke="#0f172a" stroke-width="2" />
  <line x1="130" y1="130" x2="130" y2="410" stroke="#0f172a" stroke-width="2" />
  <line x1="130" y1="270" x2="520" y2="270" stroke="#e2e8f0" />
  <text x="118" y="415" text-anchor="end" font-size="13" fill="#475569">0</text>
  <text x="118" y="275" text-anchor="end" font-size="13" fill="#475569">${Math.round(maxValue / 2)}</text>
  <text x="118" y="135" text-anchor="end" font-size="13" fill="#475569">${maxValue}</text>

  <rect x="205" y="${successY}" width="95" height="${successHeight}" rx="6" fill="#16a34a" />
  <rect x="355" y="${failedY}" width="95" height="${failedHeight}" rx="6" fill="#dc2626" />
  <text x="252" y="${successY - 12}" text-anchor="middle" font-size="17" font-weight="700" fill="#0f172a">${result.success}</text>
  <text x="402" y="${failedY - 12}" text-anchor="middle" font-size="17" font-weight="700" fill="#0f172a">${result.failed}</text>
  <text x="252" y="442" text-anchor="middle" font-size="15" fill="#334155">Successful</text>
  <text x="402" y="442" text-anchor="middle" font-size="15" fill="#334155">Failed</text>

  <text x="590" y="185" font-size="18" font-weight="700" fill="#0f172a">Result Summary</text>
  <text x="590" y="225" font-size="16" fill="#334155">Attempts: ${result.attempts}</text>
  <text x="590" y="258" font-size="16" fill="#334155">Success rate: ${format(result.successRatePercent, 2)}%</text>
  <text x="590" y="291" font-size="16" fill="#334155">Total time: ${format(result.totalSeconds, 3)} sec</text>
  <text x="590" y="324" font-size="16" fill="#334155">Throughput: ${format(result.throughputTps, 3)} TPS</text>
  <text x="590" y="357" font-size="16" fill="#334155">Avg latency: ${format(result.avgLatencyMs, 3)} ms</text>
</svg>
`;
}

async function main() {
  const reportDir = path.join(__dirname, "..", "reports");
  fs.mkdirSync(reportDir, { recursive: true });

  console.log(`Running ${ATTEMPTS} buyBond throughput attempts...`);

  const wallets = await createFundedWallets(ATTEMPTS);
  const bondContract = await deployBondContract();
  await setupBondSupply(bondContract, ATTEMPTS + 10);
  const series = await bondContract.bondSeries(1);

  let success = 0;
  let failed = 0;
  const latencies = [];
  const startedAt = process.hrtime.bigint();

  for (let i = 0; i < wallets.length; i++) {
    const txStartedAt = process.hrtime.bigint();

    try {
      const tx = await bondContract.connect(wallets[i]).buyBond(1, 1, {
        value: series.price,
      });
      await tx.wait();
      latencies.push(msBetween(txStartedAt, process.hrtime.bigint()));
      success++;
    } catch (error) {
      failed++;
    }

    if ((i + 1) % 100 === 0) {
      console.log(`Completed ${i + 1}/${ATTEMPTS} attempts...`);
    }
  }

  const finishedAt = process.hrtime.bigint();
  const totalSeconds = secondsBetween(startedAt, finishedAt);
  const avgLatencyMs = latencies.reduce((sum, value) => sum + value, 0) / latencies.length;
  const result = {
    operation: "Buy 1 bond throughput",
    attempts: ATTEMPTS,
    success,
    failed,
    successRatePercent: (success / ATTEMPTS) * 100,
    totalSeconds,
    throughputTps: success / totalSeconds,
    avgLatencyMs,
  };

  fs.writeFileSync(
    path.join(reportDir, `throughput-${ATTEMPTS}-buybond.json`),
    JSON.stringify(result, null, 2)
  );
  fs.writeFileSync(
    path.join(reportDir, `throughput-${ATTEMPTS}-buybond.csv`),
    [
      "operation,attempts,success,failed,successRatePercent,totalSeconds,throughputTps,avgLatencyMs",
      `${result.operation},${result.attempts},${result.success},${result.failed},${format(result.successRatePercent, 9)},${format(result.totalSeconds, 9)},${format(result.throughputTps, 9)},${format(result.avgLatencyMs, 9)}`,
    ].join("\n")
  );
  fs.writeFileSync(
    path.join(reportDir, `throughput-${ATTEMPTS}-buybond.svg`),
    makeThroughputSvg(result)
  );

  console.log(`\n${ATTEMPTS} Attempt Throughput Report`);
  console.log(`Operation: ${result.operation}`);
  console.log(`Attempts: ${result.attempts}`);
  console.log(`Success: ${result.success}`);
  console.log(`Failed: ${result.failed}`);
  console.log(`Success rate: ${format(result.successRatePercent, 2)}%`);
  console.log(`Total time: ${format(result.totalSeconds, 3)} seconds`);
  console.log(`Throughput: ${format(result.throughputTps, 3)} TPS`);
  console.log(`Average latency: ${format(result.avgLatencyMs, 3)} ms`);
  console.log(`Reports written to: ${reportDir}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
