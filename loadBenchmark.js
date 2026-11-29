const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const DEFAULT_SIZES = [15, 40, 60, 100, 200, 500];
const BDT_RATE_SCALE = 100;

function parseSizes() {
  if (!process.env.SIZES) {
    return DEFAULT_SIZES;
  }

  return process.env.SIZES.split(",")
    .map((size) => Number(size.trim()))
    .filter((size) => Number.isInteger(size) && size > 0);
}

function nowNs() {
  return process.hrtime.bigint();
}

function secondsBetween(startedAt, finishedAt) {
  return Number(finishedAt - startedAt) / 1_000_000_000;
}

function msBetween(startedAt, finishedAt) {
  return Number(finishedAt - startedAt) / 1_000_000;
}

function formatNumber(value, digits = 6) {
  return Number(value).toFixed(digits);
}

function identityHash(value) {
  return ethers.utils.sha256(ethers.utils.toUtf8Bytes(value));
}

async function deployContracts() {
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

  return {
    userContract,
    bondContract,
    notificationContract,
    lotteryContract,
  };
}

async function createFundedWallets(count, deployer) {
  const wallets = [];
  const fundingAmount = ethers.utils.parseEther("1");
  const fundingHex = ethers.utils.hexStripZeros(fundingAmount.toHexString());

  for (let i = 0; i < count; i++) {
    const wallet = ethers.Wallet.createRandom().connect(ethers.provider);

    try {
      await ethers.provider.send("hardhat_setBalance", [wallet.address, fundingHex]);
    } catch (error) {
      const fundingTx = await deployer.sendTransaction({
        to: wallet.address,
        value: fundingAmount,
      });
      await fundingTx.wait();
    }

    wallets.push(wallet);
  }

  return wallets;
}

async function setupBondSeries(bondContract, amountPerSeries) {
  for (let start = 0; start < 84; start += 12) {
    const tx = await bondContract.createPrizeBondsBatch(
      amountPerSeries,
      start,
      Math.min(12, 84 - start)
    );
    await tx.wait();
  }
}

async function measureTransactions(operation, attempts, txFactories, bdtRateScaled) {
  let success = 0;
  let failed = 0;
  let totalGasUsed = ethers.BigNumber.from(0);
  let totalCostWei = ethers.BigNumber.from(0);
  const latencies = [];

  const batchStartedAt = nowNs();

  for (const txFactory of txFactories) {
    const txStartedAt = nowNs();

    try {
      const tx = await txFactory();
      const receipt = await tx.wait();
      const txFinishedAt = nowNs();
      const gasPrice = receipt.effectiveGasPrice || tx.gasPrice;

      totalGasUsed = totalGasUsed.add(receipt.gasUsed);
      totalCostWei = totalCostWei.add(receipt.gasUsed.mul(gasPrice));
      latencies.push(msBetween(txStartedAt, txFinishedAt));
      success++;
    } catch (error) {
      failed++;
    }
  }

  const batchFinishedAt = nowNs();
  const seconds = secondsBetween(batchStartedAt, batchFinishedAt);
  const avgGasUsed = success > 0 ? Number(totalGasUsed.toString()) / success : 0;
  const avgCostEth = success > 0 ? Number(ethers.utils.formatEther(totalCostWei)) / success : 0;
  const bdtPerEth = Number(bdtRateScaled.toString()) / BDT_RATE_SCALE;
  const avgCostBdt = avgCostEth * bdtPerEth;
  const avgLatencyMs = success > 0 ? latencies.reduce((sum, value) => sum + value, 0) / success : 0;

  return {
    operation,
    attempts,
    success,
    failed,
    successRatePercent: attempts > 0 ? (success / attempts) * 100 : 0,
    totalSeconds: seconds,
    throughputTps: success > 0 ? success / seconds : 0,
    avgLatencyMs,
    avgGasUsed,
    avgCostEth,
    avgCostBdt,
  };
}

function toCsv(rows) {
  const headers = [
    "operation",
    "attempts",
    "success",
    "failed",
    "successRatePercent",
    "totalSeconds",
    "throughputTps",
    "avgLatencyMs",
    "avgGasUsed",
    "avgCostEth",
    "avgCostBdt",
  ];

  const lines = [headers.join(",")];

  for (const row of rows) {
    lines.push(
      headers
        .map((header) => {
          const value = row[header];
          return typeof value === "number" ? formatNumber(value, 9) : `"${value}"`;
        })
        .join(",")
    );
  }

  return lines.join("\n");
}

function groupByOperation(rows) {
  return rows.reduce((groups, row) => {
    if (!groups[row.operation]) {
      groups[row.operation] = [];
    }
    groups[row.operation].push(row);
    return groups;
  }, {});
}

function colorFor(index) {
  const colors = ["#2563eb", "#dc2626", "#16a34a", "#7c3aed", "#ea580c", "#0891b2", "#be123c"];
  return colors[index % colors.length];
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function chartFrame(width, height, title, subtitle = "") {
  return `
  <defs>
    <filter id="softShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#0f172a" flood-opacity="0.10"/>
    </filter>
  </defs>
  <rect width="100%" height="100%" fill="#f8fafc" />
  <rect x="28" y="24" width="${width - 56}" height="${height - 48}" rx="18" fill="#ffffff" filter="url(#softShadow)" />
  <text x="${width / 2}" y="62" text-anchor="middle" font-size="28" font-weight="700" fill="#0f172a">${escapeXml(title)}</text>
  ${
    subtitle
      ? `<text x="${width / 2}" y="91" text-anchor="middle" font-size="15" fill="#64748b">${escapeXml(subtitle)}</text>`
      : ""
  }
`;
}

function makeLineChartSvg(title, rows, metricKey, yLabel) {
  const width = 1000;
  const height = 660;
  const margin = { top: 125, right: 230, bottom: 95, left: 105 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const grouped = groupByOperation(rows);
  const sizes = [...new Set(rows.map((row) => row.attempts))].sort((a, b) => a - b);
  const minX = Math.min(...sizes);
  const maxX = Math.max(...sizes);
  const maxY = Math.max(...rows.map((row) => row[metricKey]), 1);

  function xScale(value) {
    if (maxX === minX) return margin.left + plotWidth / 2;
    return margin.left + ((value - minX) / (maxX - minX)) * plotWidth;
  }

  function yScale(value) {
    return margin.top + plotHeight - (value / maxY) * plotHeight;
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => maxY * ratio);
  const lines = [];
  let legendIndex = 0;

  for (const [operation, operationRows] of Object.entries(grouped)) {
    const sortedRows = operationRows.slice().sort((a, b) => a.attempts - b.attempts);
    const color = colorFor(legendIndex);
    const points = sortedRows.map((row) => `${xScale(row.attempts)},${yScale(row[metricKey])}`).join(" ");

    lines.push(`<polyline fill="none" stroke="${color}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" points="${points}" />`);

    for (const row of sortedRows) {
      lines.push(`<circle cx="${xScale(row.attempts)}" cy="${yScale(row[metricKey])}" r="5.5" fill="#ffffff" stroke="${color}" stroke-width="3" />`);
    }

    const legendY = margin.top + legendIndex * 30;
    lines.push(`<rect x="${width - margin.right + 30}" y="${legendY - 11}" width="18" height="18" rx="4" fill="${color}" />`);
    lines.push(`<text x="${width - margin.right + 58}" y="${legendY + 3}" font-size="15" fill="#334155">${escapeXml(operation)}</text>`);
    legendIndex++;
  }

  const xTickElements = sizes
    .map((size) => {
      const x = xScale(size);
      return `
        <line x1="${x}" y1="${margin.top}" x2="${x}" y2="${margin.top + plotHeight}" stroke="#eef2f7" />
        <text x="${x}" y="${margin.top + plotHeight + 34}" text-anchor="middle" font-size="14" fill="#475569">${size}</text>
      `;
    })
    .join("");

  const yTickElements = yTicks
    .map((tick) => {
      const y = yScale(tick);
      return `
        <line x1="${margin.left}" y1="${y}" x2="${margin.left + plotWidth}" y2="${y}" stroke="#e2e8f0" />
        <text x="${margin.left - 12}" y="${y + 5}" text-anchor="end" font-size="14" fill="#475569">${formatNumber(tick, 2)}</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  ${chartFrame(width, height, title, "Local Hardhat blockchain benchmark")}
  ${xTickElements}
  ${yTickElements}
  <line x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <text x="${margin.left + plotWidth / 2}" y="${height - 35}" text-anchor="middle" font-size="17" fill="#0f172a">Number of Attempts</text>
  <text transform="translate(34 ${margin.top + plotHeight / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="#0f172a">${escapeXml(yLabel)}</text>
  ${lines.join("\n  ")}
</svg>
`;
}

function makeStackedSuccessFailureSvg(title, rows, subtitle = "Green indicates successful transactions; red indicates rejected or failed transactions") {
  const width = 1200;
  const height = 720;
  const margin = { top: 125, right: 55, bottom: 185, left: 105 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxY = Math.max(...rows.map((row) => row.attempts), 1);
  const barGap = 8;
  const barWidth = Math.max(16, (plotWidth - barGap * (rows.length - 1)) / rows.length);

  function xScale(index) {
    return margin.left + index * (barWidth + barGap);
  }

  function yScale(value) {
    return margin.top + plotHeight - (value / maxY) * plotHeight;
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => maxY * ratio);
  const yTickElements = yTicks
    .map((tick) => {
      const y = yScale(tick);
      return `
        <line x1="${margin.left}" y1="${y}" x2="${margin.left + plotWidth}" y2="${y}" stroke="#e2e8f0" />
        <text x="${margin.left - 12}" y="${y + 5}" text-anchor="end" font-size="14" fill="#475569">${formatNumber(tick, 0)}</text>
      `;
    })
    .join("");

  const bars = rows
    .map((row, index) => {
      const x = xScale(index);
      const successHeight = (row.success / maxY) * plotHeight;
      const failedHeight = (row.failed / maxY) * plotHeight;
      const successY = margin.top + plotHeight - successHeight;
      const failedY = successY - failedHeight;
      const label = `${row.operation} (${row.attempts})`;

      return `
        <rect x="${x}" y="${successY}" width="${barWidth}" height="${successHeight}" rx="3" fill="#16a34a" />
        <rect x="${x}" y="${failedY}" width="${barWidth}" height="${failedHeight}" rx="3" fill="#dc2626" />
        <text x="${x + barWidth / 2}" y="${failedY - 8}" text-anchor="middle" font-size="11" fill="#475569">${row.success}/${row.attempts}</text>
        <text x="${x + barWidth / 2}" y="${margin.top + plotHeight + 20}" text-anchor="end" transform="rotate(-46 ${x + barWidth / 2} ${margin.top + plotHeight + 20})" font-size="12" fill="#475569">${escapeXml(label)}</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  ${chartFrame(width, height, title, subtitle)}
  ${yTickElements}
  <line x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <text transform="translate(34 ${margin.top + plotHeight / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="#0f172a">Transaction Count</text>
  <rect x="${width - 245}" y="72" width="18" height="18" rx="4" fill="#16a34a" />
  <text x="${width - 219}" y="86" font-size="15" fill="#334155">Successful</text>
  <rect x="${width - 245}" y="100" width="18" height="18" rx="4" fill="#dc2626" />
  <text x="${width - 219}" y="114" font-size="15" fill="#334155">Rejected / Failed</text>
  ${bars}
</svg>
`;
}

function makeStackedSuccessFailurePercentSvg(title, rows, subtitle = "Each bar totals 100%; labels show raw success and rejected counts") {
  const width = 1200;
  const height = 720;
  const margin = { top: 125, right: 55, bottom: 160, left: 105 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxY = 100;
  const barGap = 28;
  const barWidth = Math.max(46, (plotWidth - barGap * (rows.length - 1)) / rows.length);

  function xScale(index) {
    return margin.left + index * (barWidth + barGap);
  }

  function yScale(value) {
    return margin.top + plotHeight - (value / maxY) * plotHeight;
  }

  const yTicks = [0, 25, 50, 75, 100];
  const yTickElements = yTicks
    .map((tick) => {
      const y = yScale(tick);
      return `
        <line x1="${margin.left}" y1="${y}" x2="${margin.left + plotWidth}" y2="${y}" stroke="#e2e8f0" />
        <text x="${margin.left - 12}" y="${y + 5}" text-anchor="end" font-size="14" fill="#475569">${tick}%</text>
      `;
    })
    .join("");

  const bars = rows
    .map((row, index) => {
      const x = xScale(index);
      const successPercent = row.attempts > 0 ? (row.success / row.attempts) * 100 : 0;
      const failedPercent = row.attempts > 0 ? (row.failed / row.attempts) * 100 : 0;
      const successHeight = (successPercent / maxY) * plotHeight;
      const failedHeight = (failedPercent / maxY) * plotHeight;
      const successY = margin.top + plotHeight - successHeight;
      const failedY = successY - failedHeight;
      const label = `${row.attempts} attempts`;

      return `
        <rect x="${x}" y="${successY}" width="${barWidth}" height="${successHeight}" rx="5" fill="#16a34a" />
        <rect x="${x}" y="${failedY}" width="${barWidth}" height="${failedHeight}" rx="5" fill="#dc2626" />
        <text x="${x + barWidth / 2}" y="${successY + successHeight / 2 + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#ffffff">${formatNumber(successPercent, 1)}%</text>
        ${
          failedPercent > 0
            ? `<text x="${x + barWidth / 2}" y="${failedY + failedHeight / 2 + 5}" text-anchor="middle" font-size="14" font-weight="700" fill="#ffffff">${formatNumber(failedPercent, 1)}%</text>`
            : ""
        }
        <text x="${x + barWidth / 2}" y="${margin.top + plotHeight + 28}" text-anchor="middle" font-size="14" font-weight="700" fill="#334155">${escapeXml(label)}</text>
        <text x="${x + barWidth / 2}" y="${margin.top + plotHeight + 52}" text-anchor="middle" font-size="12" fill="#64748b">${row.success} success, ${row.failed} rejected</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  ${chartFrame(width, height, title, subtitle)}
  ${yTickElements}
  <line x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <text transform="translate(34 ${margin.top + plotHeight / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="#0f172a">Transaction Share (%)</text>
  <rect x="${width - 245}" y="72" width="18" height="18" rx="4" fill="#16a34a" />
  <text x="${width - 219}" y="86" font-size="15" fill="#334155">Successful</text>
  <rect x="${width - 245}" y="100" width="18" height="18" rx="4" fill="#dc2626" />
  <text x="${width - 219}" y="114" font-size="15" fill="#334155">Rejected / Failed</text>
  ${bars}
</svg>
`;
}

function polarToCartesian(cx, cy, radius, angleDegrees) {
  const angleRadians = ((angleDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + radius * Math.cos(angleRadians),
    y: cy + radius * Math.sin(angleRadians),
  };
}

function describeArc(cx, cy, radius, startAngle, endAngle) {
  const start = polarToCartesian(cx, cy, radius, endAngle);
  const end = polarToCartesian(cx, cy, radius, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? "0" : "1";

  return [
    `M ${cx} ${cy}`,
    `L ${start.x} ${start.y}`,
    `A ${radius} ${radius} 0 ${largeArcFlag} 0 ${end.x} ${end.y}`,
    "Z",
  ].join(" ");
}

function makeSuccessFailurePieSvg(rows) {
  const targetRow = rows
    .filter((row) => row.operation === "Buy 1 bond limited supply")
    .sort((a, b) => b.attempts - a.attempts)[0];

  if (!targetRow) {
    return "";
  }

  const width = 900;
  const height = 620;
  const cx = 330;
  const cy = 330;
  const radius = 185;
  const successPercent = targetRow.attempts > 0 ? (targetRow.success / targetRow.attempts) * 100 : 0;
  const failedPercent = targetRow.attempts > 0 ? (targetRow.failed / targetRow.attempts) * 100 : 0;
  const successAngle = (successPercent / 100) * 360;
  const successArc = describeArc(cx, cy, radius, 0, successAngle);
  const failedArc = describeArc(cx, cy, radius, successAngle, 360);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  ${chartFrame(width, height, "Success vs Rejection Distribution", `Limited bond supply test at ${targetRow.attempts} attempts`)}
  <path d="${successArc}" fill="#16a34a" stroke="#ffffff" stroke-width="5" />
  <path d="${failedArc}" fill="#dc2626" stroke="#ffffff" stroke-width="5" />
  <circle cx="${cx}" cy="${cy}" r="88" fill="#ffffff" />
  <text x="${cx}" y="${cy - 8}" text-anchor="middle" font-size="32" font-weight="700" fill="#0f172a">${targetRow.attempts}</text>
  <text x="${cx}" y="${cy + 24}" text-anchor="middle" font-size="15" fill="#64748b">Total Attempts</text>
  <text x="615" y="245" font-size="20" font-weight="700" fill="#0f172a">Result Summary</text>
  <rect x="615" y="278" width="22" height="22" rx="5" fill="#16a34a" />
  <text x="650" y="296" font-size="17" fill="#334155">Successful: ${targetRow.success} (${formatNumber(successPercent, 1)}%)</text>
  <rect x="615" y="322" width="22" height="22" rx="5" fill="#dc2626" />
  <text x="650" y="340" font-size="17" fill="#334155">Rejected: ${targetRow.failed} (${formatNumber(failedPercent, 1)}%)</text>
  <text x="615" y="395" font-size="15" fill="#64748b">Rejection reason:</text>
  <text x="615" y="420" font-size="15" fill="#64748b">Available bond supply was lower</text>
  <text x="615" y="443" font-size="15" fill="#64748b">than attempted purchases.</text>
</svg>
`;
}

function makeGroupedBarChartSvg(title, rows, metricKey, yLabel) {
  const width = 1200;
  const height = 720;
  const margin = { top: 125, right: 55, bottom: 185, left: 110 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const maxY = Math.max(...rows.map((row) => row[metricKey]), 1);
  const barGap = 8;
  const barWidth = Math.max(16, (plotWidth - barGap * (rows.length - 1)) / rows.length);

  function xScale(index) {
    return margin.left + index * (barWidth + barGap);
  }

  function yScale(value) {
    return margin.top + plotHeight - (value / maxY) * plotHeight;
  }

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => maxY * ratio);
  const yTickElements = yTicks
    .map((tick) => {
      const y = yScale(tick);
      return `
        <line x1="${margin.left}" y1="${y}" x2="${margin.left + plotWidth}" y2="${y}" stroke="#e2e8f0" />
        <text x="${margin.left - 12}" y="${y + 5}" text-anchor="end" font-size="14" fill="#475569">${formatNumber(tick, 2)}</text>
      `;
    })
    .join("");

  const bars = rows
    .map((row, index) => {
      const x = xScale(index);
      const barHeight = (row[metricKey] / maxY) * plotHeight;
      const y = margin.top + plotHeight - barHeight;
      const label = `${row.operation} (${row.attempts})`;

      return `
        <rect x="${x}" y="${y}" width="${barWidth}" height="${barHeight}" rx="4" fill="${colorFor(index)}" />
        <text x="${x + barWidth / 2}" y="${margin.top + plotHeight + 20}" text-anchor="end" transform="rotate(-46 ${x + barWidth / 2} ${margin.top + plotHeight + 20})" font-size="12" fill="#475569">${escapeXml(label)}</text>
      `;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
  </style>
  ${chartFrame(width, height, title, "Comparison by test case and attempt size")}
  ${yTickElements}
  <line x1="${margin.left}" y1="${margin.top + plotHeight}" x2="${margin.left + plotWidth}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <line x1="${margin.left}" y1="${margin.top}" x2="${margin.left}" y2="${margin.top + plotHeight}" stroke="#0f172a" stroke-width="2" />
  <text transform="translate(34 ${margin.top + plotHeight / 2}) rotate(-90)" text-anchor="middle" font-size="17" fill="#0f172a">${escapeXml(yLabel)}</text>
  ${bars}
</svg>
`;
}

function writeReports(rows) {
  const reportDir = path.join(__dirname, "..", "reports");
  fs.mkdirSync(reportDir, { recursive: true });

  fs.writeFileSync(path.join(reportDir, "load-benchmark-results.json"), JSON.stringify(rows, null, 2));
  fs.writeFileSync(path.join(reportDir, "load-benchmark-results.csv"), toCsv(rows));
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-throughput.svg"),
    makeLineChartSvg("Throughput Under Increasing Load", rows, "throughputTps", "Throughput (TPS)")
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-latency.svg"),
    makeLineChartSvg("Average Latency Under Increasing Load", rows, "avgLatencyMs", "Average Latency (ms)")
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-gas.svg"),
    makeLineChartSvg("Average Gas Used Under Increasing Load", rows, "avgGasUsed", "Average Gas Used")
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-cost-bdt.svg"),
    makeLineChartSvg("Average Transaction Cost Under Increasing Load", rows, "avgCostBdt", "Average Cost (BDT)")
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-success-vs-failed.svg"),
    makeStackedSuccessFailureSvg("Successful vs Rejected Transactions", rows)
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-limited-supply-success-vs-failed.svg"),
    makeStackedSuccessFailurePercentSvg(
      "Success and Rejection Under Limited Bond Supply",
      rows.filter((row) => row.operation === "Buy 1 bond limited supply"),
      "This chart intentionally limits available bonds to show valid contract-level rejections"
    )
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-limited-supply-pie.svg"),
    makeSuccessFailurePieSvg(rows)
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-gas-bars.svg"),
    makeGroupedBarChartSvg("Average Gas Used by Test Case", rows, "avgGasUsed", "Average Gas Used")
  );
  fs.writeFileSync(
    path.join(reportDir, "load-benchmark-cost-bdt-bars.svg"),
    makeGroupedBarChartSvg("Average BDT Cost by Test Case", rows, "avgCostBdt", "Average Cost (BDT)")
  );

  return reportDir;
}

async function runRegistrationBenchmark(size, deployer) {
  const { userContract, bondContract } = await deployContracts();
  const wallets = await createFundedWallets(size, deployer);
  const bdtRateScaled = await bondContract.bdtToEthRate();

  return measureTransactions(
    "Customer registration",
    size,
    wallets.map((wallet, index) => () =>
      userContract.connect(wallet).registerCustomer(`Customer ${index + 1}`, identityHash(String(1000000000 + index)))
    ),
    bdtRateScaled
  );
}

async function runBuyBondBenchmark(size, deployer) {
  const { bondContract } = await deployContracts();
  const wallets = await createFundedWallets(size, deployer);
  await setupBondSeries(bondContract, size + 5);
  const series = await bondContract.bondSeries(1);
  const bdtRateScaled = await bondContract.bdtToEthRate();

  return measureTransactions(
    "Buy 1 bond",
    size,
    wallets.map((wallet) => () =>
      bondContract.connect(wallet).buyBond(1, 1, { value: series.price })
    ),
    bdtRateScaled
  );
}

async function runBuyBondLimitedSupplyBenchmark(size, deployer) {
  const { bondContract } = await deployContracts();
  const wallets = await createFundedWallets(size, deployer);
  const availableSupply = Math.max(1, Math.floor(size * 0.7));
  await setupBondSeries(bondContract, availableSupply);
  const series = await bondContract.bondSeries(1);
  const bdtRateScaled = await bondContract.bdtToEthRate();

  return measureTransactions(
    "Buy 1 bond limited supply",
    size,
    wallets.map((wallet) => () =>
      bondContract.connect(wallet).buyBond(1, 1, { value: series.price })
    ),
    bdtRateScaled
  );
}

async function runNotificationBenchmark(size, deployer) {
  const { notificationContract, bondContract } = await deployContracts();
  const wallets = await createFundedWallets(size, deployer);
  const bdtRateScaled = await bondContract.bdtToEthRate();

  return measureTransactions(
    "Notification write",
    size,
    wallets.map((wallet, index) => () =>
      notificationContract.sendLotteryAnnouncement([wallet.address], index + 1)
    ),
    bdtRateScaled
  );
}

async function runMarkReadBenchmark(size, deployer) {
  const { notificationContract, bondContract } = await deployContracts();
  const wallets = await createFundedWallets(size, deployer);
  const bdtRateScaled = await bondContract.bdtToEthRate();

  for (let i = 0; i < wallets.length; i++) {
    const tx = await notificationContract.sendLotteryAnnouncement([wallets[i].address], i + 1);
    await tx.wait();
  }

  return measureTransactions(
    "Mark notification read",
    size,
    wallets.map((wallet) => () =>
      notificationContract.connect(wallet).markAsRead(0)
    ),
    bdtRateScaled
  );
}

async function main() {
  const [deployer] = await ethers.getSigners();
  const sizes = parseSizes();
  const rows = [];

  console.log(`Running load benchmark for attempts: ${sizes.join(", ")}`);

  for (const size of sizes) {
    console.log(`\nAttempt size: ${size}`);

    const benchmarks = [
      runRegistrationBenchmark,
      runBuyBondBenchmark,
      runBuyBondLimitedSupplyBenchmark,
      runNotificationBenchmark,
      runMarkReadBenchmark,
    ];

    for (const benchmark of benchmarks) {
      const row = await benchmark(size, deployer);
      rows.push(row);
      console.log(
        `${row.operation}: success=${row.success}/${row.attempts}, ` +
          `time=${formatNumber(row.totalSeconds, 3)}s, ` +
          `TPS=${formatNumber(row.throughputTps, 3)}, ` +
          `avgLatency=${formatNumber(row.avgLatencyMs, 3)}ms, ` +
          `avgGas=${formatNumber(row.avgGasUsed, 2)}, ` +
          `avgBDT=${formatNumber(row.avgCostBdt, 6)}`
      );
    }
  }

  const reportDir = writeReports(rows);
  console.log(`\nReports written to: ${reportDir}`);
  console.log("Generated files:");
  console.log("- load-benchmark-results.csv");
  console.log("- load-benchmark-results.json");
  console.log("- load-benchmark-throughput.svg");
  console.log("- load-benchmark-latency.svg");
  console.log("- load-benchmark-gas.svg");
  console.log("- load-benchmark-cost-bdt.svg");
  console.log("- load-benchmark-success-vs-failed.svg");
  console.log("- load-benchmark-limited-supply-success-vs-failed.svg");
  console.log("- load-benchmark-limited-supply-pie.svg");
  console.log("- load-benchmark-gas-bars.svg");
  console.log("- load-benchmark-cost-bdt-bars.svg");
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = {
  writeReports,
};
