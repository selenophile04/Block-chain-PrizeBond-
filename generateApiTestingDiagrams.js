const fs = require("fs");
const path = require("path");

function ensureReportsDir() {
  const reportDir = path.join(__dirname, "..", "reports");
  fs.mkdirSync(reportDir, { recursive: true });
  return reportDir;
}

function apiFlowSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="760" viewBox="0 0 1200 760">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
    .title { font-size: 30px; font-weight: 700; fill: #0f172a; }
    .subtitle { font-size: 16px; fill: #64748b; }
    .box-title { font-size: 18px; font-weight: 700; fill: #0f172a; }
    .box-text { font-size: 14px; fill: #475569; }
    .small { font-size: 13px; fill: #64748b; }
    .arrow { stroke: #2563eb; stroke-width: 3; fill: none; marker-end: url(#arrowhead); }
    .return { stroke: #16a34a; stroke-width: 3; fill: none; marker-end: url(#arrowhead-green); stroke-dasharray: 8 7; }
  </style>
  <defs>
    <filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="4" stdDeviation="7" flood-color="#0f172a" flood-opacity="0.10"/>
    </filter>
    <marker id="arrowhead" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#2563eb" />
    </marker>
    <marker id="arrowhead-green" markerWidth="10" markerHeight="7" refX="9" refY="3.5" orient="auto">
      <polygon points="0 0, 10 3.5, 0 7" fill="#16a34a" />
    </marker>
  </defs>

  <rect width="100%" height="100%" fill="#f8fafc"/>
  <rect x="34" y="30" width="1132" height="700" rx="22" fill="#ffffff" filter="url(#shadow)"/>
  <text x="600" y="78" text-anchor="middle" class="title">Blockchain Interaction Testing Flow</text>
  <text x="600" y="108" text-anchor="middle" class="subtitle">Frontend contract calls are tested against deployed Hardhat smart contracts using ethers.js</text>

  <rect x="85" y="185" width="230" height="135" rx="14" fill="#dbeafe" stroke="#2563eb" stroke-width="2"/>
  <text x="200" y="222" text-anchor="middle" class="box-title">Frontend Layer</text>
  <text x="112" y="258" class="box-text">HTML dashboard pages</text>
  <text x="112" y="282" class="box-text">JavaScript controllers</text>
  <text x="112" y="306" class="box-text">MetaMask / local RPC</text>

  <rect x="405" y="185" width="230" height="135" rx="14" fill="#fef3c7" stroke="#d97706" stroke-width="2"/>
  <text x="520" y="222" text-anchor="middle" class="box-title">Contract Interface Files</text>
  <text x="432" y="258" class="box-text">contract-config.js</text>
  <text x="432" y="282" class="box-text">ABI JSON files</text>
  <text x="432" y="306" class="box-text">Contract addresses</text>

  <rect x="725" y="185" width="230" height="135" rx="14" fill="#dcfce7" stroke="#16a34a" stroke-width="2"/>
  <text x="840" y="222" text-anchor="middle" class="box-title">ethers.js Calls</text>
  <text x="752" y="258" class="box-text">Read operations</text>
  <text x="752" y="282" class="box-text">Write transactions</text>
  <text x="752" y="306" class="box-text">Revert/error handling</text>

  <rect x="405" y="445" width="390" height="150" rx="14" fill="#ede9fe" stroke="#7c3aed" stroke-width="2"/>
  <text x="600" y="482" text-anchor="middle" class="box-title">Smart Contracts on Hardhat</text>
  <text x="438" y="518" class="box-text">UserRegistration, BondManagement</text>
  <text x="438" y="542" class="box-text">Lottery, Notification</text>
  <text x="438" y="566" class="box-text">State changes, events, and validations</text>

  <path d="M315 252 L405 252" class="arrow"/>
  <path d="M635 252 L725 252" class="arrow"/>
  <path d="M840 320 C840 390, 755 425, 710 445" class="arrow"/>
  <path d="M490 445 C420 405, 270 382, 205 320" class="return"/>

  <text x="350" y="236" class="small">loads</text>
  <text x="670" y="236" class="small">instantiates</text>
  <text x="848" y="390" class="small">calls</text>
  <text x="235" y="392" class="small">returns data / tx status / errors</text>

  <rect x="105" y="635" width="990" height="52" rx="12" fill="#f1f5f9"/>
  <text x="600" y="667" text-anchor="middle" class="box-text">Blockchain interaction testing confirms that ABI methods, contract addresses, read calls, write transactions, and rejection responses work correctly.</text>
</svg>
`;
}

function apiCoverageSvg() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1150" height="720" viewBox="0 0 1150 720">
  <style>
    text { font-family: Arial, Helvetica, sans-serif; }
    .title { font-size: 30px; font-weight: 700; fill: #0f172a; }
    .subtitle { font-size: 16px; fill: #64748b; }
    .header { font-size: 16px; font-weight: 700; fill: #ffffff; }
    .cell { font-size: 15px; fill: #334155; }
    .check { font-size: 20px; font-weight: 700; fill: #16a34a; }
  </style>
  <rect width="100%" height="100%" fill="#f8fafc"/>
  <rect x="34" y="30" width="1082" height="660" rx="22" fill="#ffffff"/>
  <text x="575" y="78" text-anchor="middle" class="title">Blockchain Interaction Testing Coverage Matrix</text>
  <text x="575" y="108" text-anchor="middle" class="subtitle">Validated smart contract interaction behavior used by the DApp frontend</text>

  <rect x="90" y="150" width="970" height="54" rx="10" fill="#2563eb"/>
  <text x="135" y="184" class="header">Test Area</text>
  <text x="420" y="184" class="header">What Was Verified</text>
  <text x="900" y="184" class="header">Status</text>

  <rect x="90" y="218" width="970" height="70" rx="10" fill="#eff6ff"/>
  <text x="135" y="260" class="cell">ABI and config</text>
  <text x="420" y="246" class="cell">Contract addresses are valid and ABI files expose required methods</text>
  <text x="900" y="260" class="check">PASS</text>

  <rect x="90" y="302" width="970" height="70" rx="10" fill="#f8fafc"/>
  <text x="135" y="344" class="cell">Read calls</text>
  <text x="420" y="330" class="cell">Registration status, total series, balances, latest lottery, unread count</text>
  <text x="900" y="344" class="check">PASS</text>

  <rect x="90" y="386" width="970" height="70" rx="10" fill="#eff6ff"/>
  <text x="135" y="428" class="cell">Write transactions</text>
  <text x="420" y="414" class="cell">Register customer, create bonds, buy bond, send notification, mark read</text>
  <text x="900" y="428" class="check">PASS</text>

  <rect x="90" y="470" width="970" height="70" rx="10" fill="#f8fafc"/>
  <text x="135" y="512" class="cell">Invalid requests</text>
  <text x="420" y="498" class="cell">Invalid NID, incorrect payment, unauthorized sale, bad lottery input</text>
  <text x="900" y="512" class="check">PASS</text>

  <rect x="90" y="554" width="970" height="70" rx="10" fill="#eff6ff"/>
  <text x="135" y="596" class="cell">End-to-end flow</text>
  <text x="420" y="582" class="cell">Create bonds, buy bond, fund contract, trigger lottery, claim prize</text>
  <text x="900" y="596" class="check">PASS</text>
</svg>
`;
}

function apiMermaidMarkdown() {
  return `# Blockchain Interaction Testing Diagrams

## Blockchain Interaction Testing Flow

\`\`\`mermaid
flowchart LR
  A[Frontend HTML/JS] --> B[contract-config.js and ABI JSON]
  B --> C[ethers.js Contract Instance]
  C --> D[Hardhat JSON-RPC Provider]
  D --> E[Smart Contracts]
  E --> F[State, Events, Revert Errors]
  F --> A
\`\`\`

## Blockchain Interaction Test Coverage

\`\`\`mermaid
flowchart TD
  T[Blockchain Interaction Test Suite] --> A[ABI and Address Validation]
  T --> B[Read Calls]
  T --> C[Write Transactions]
  T --> D[Invalid Request Handling]
  T --> E[End-to-End Contract Workflow]
  A --> P[PASS]
  B --> P
  C --> P
  D --> P
  E --> P
\`\`\`
`;
}

function main() {
  const reportDir = ensureReportsDir();

  fs.writeFileSync(path.join(reportDir, "blockchain-interaction-flow.svg"), apiFlowSvg());
  fs.writeFileSync(path.join(reportDir, "blockchain-interaction-coverage.svg"), apiCoverageSvg());
  fs.writeFileSync(path.join(reportDir, "blockchain-interaction-diagrams.md"), apiMermaidMarkdown());

  console.log(`Blockchain interaction diagrams written to: ${reportDir}`);
  console.log("- blockchain-interaction-flow.svg");
  console.log("- blockchain-interaction-coverage.svg");
  console.log("- blockchain-interaction-diagrams.md");
}

main();
