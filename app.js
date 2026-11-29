// Global variables
let provider;
let signer;
let userAddress;
let contracts = {};

// BDT Exchange Rate (adjustable)
const BDT_RATE = 236367.44; // 1 ETH = 236,367.44 BDT

// Initialize Web3
async function initWeb3() {
    if (typeof window.ethereum !== 'undefined') {
        try {
            provider = new ethers.BrowserProvider(window.ethereum);
            await provider.send("eth_requestAccounts", []);
            signer = await provider.getSigner();
            userAddress = await signer.getAddress();
            return true;
        } catch (error) {
            console.error("Error connecting to MetaMask:", error);
            showStatus("Please install MetaMask to use this app", "error");
            return false;
        }
    } else {
        showStatus("Please install MetaMask to use this app", "error");
        return false;
    }
}

// Load all contracts
async function loadContracts() {
    try {
        const contractNames = ['BondManagement', 'Lottery', 'Notification', 'UserRegistration'];
        
        for (const name of contractNames) {
            const response = await fetch(`js/abis/${name}.json?v=${Date.now()}`, { cache: 'no-store' });
            const abi = await response.json();
            contracts[name] = new ethers.Contract(
                CONTRACT_ADDRESSES[name],
                abi,
                signer
            );
        }
        
        return true;
    } catch (error) {
        console.error("Error loading contracts:", error);
        showStatus("Error loading contracts. Make sure contracts are deployed.", "error");
        return false;
    }
}

// Check if user is deployer
async function isDeployer(address) {
    try {
        const deployer = await contracts.BondManagement.deployer();
        return address.toLowerCase() === deployer.toLowerCase();
    } catch (error) {
        console.error("Error checking deployer status:", error);
        return false;
    }
}

// BDT Conversion Functions
function weiToBdt(wei) {
    const eth = parseFloat(ethers.formatEther(wei));
    const bdt = eth * BDT_RATE;
    return bdt.toFixed(2);
}

function bdtToWei(bdt) {
    // Parse as float and ensure precision
    const bdtValue = parseFloat(bdt);
    if (isNaN(bdtValue) || bdtValue < 0) {
        throw new Error('Invalid BDT amount');
    }
    const eth = bdtValue / BDT_RATE;
    // Use toFixed to get exact decimal string
    const ethString = eth.toFixed(18);
    return ethers.parseEther(ethString);
}

function formatBdt(wei) {
    const bdt = weiToBdt(wei);
    const eth = formatEth(wei);
    return `৳${Number(bdt).toLocaleString('en-BD')} BDT (${eth} ETH)`;
}

function calculatePrizeTax(wei) {
    return (BigInt(wei.toString()) * 20n) / 100n;
}

function calculateNetPrize(wei) {
    const gross = BigInt(wei.toString());
    return gross - calculatePrizeTax(gross);
}

function renderPrizeDeduction(prizeAmount, claimed = false) {
    const taxAmount = calculatePrizeTax(prizeAmount);
    const netPrize = calculateNetPrize(prizeAmount);
    return `
        <p class="prize-text">${claimed ? 'Claimed Gross Prize' : 'WINNER! Gross Prize'}: ${formatBdt(prizeAmount)}</p>
        <p class="tax-warning">20% tax deducted: ${formatBdt(taxAmount)}</p>
        <p class="net-prize">Net receivable: ${formatBdt(netPrize)}</p>
    `;
}

// Format address
function formatAddress(address) {
    return `${address.substring(0, 6)}...${address.substring(address.length - 4)}`;
}

// Format ETH amount
function formatEth(wei) {
    return parseFloat(ethers.formatEther(wei)).toFixed(4);
}

// Show status message
function showStatus(message, type = 'info') {
    let statusDiv = document.getElementById('statusMessage');
    if (!statusDiv) {
        statusDiv = document.createElement('div');
        statusDiv.id = 'statusMessage';
        document.body.appendChild(statusDiv);
    }

    if (statusDiv) {
        statusDiv.textContent = message;
        statusDiv.className = `status-message status-toast ${type}`;
        statusDiv.style.display = 'block';
        
        setTimeout(() => {
            statusDiv.style.display = 'none';
        }, 5000);
    }
}

// Parse ETH to Wei
function parseEthToWei(eth) {
    return ethers.parseEther(eth.toString());
}

// Wait for transaction
async function waitForTransaction(tx, successMessage) {
    try {
        showStatus("Transaction pending...", "info");
        const receipt = await tx.wait();
        showStatus(successMessage, "success");
        return receipt;
    } catch (error) {
        console.error("Transaction error:", error);
        showStatus("Transaction failed: " + error.message, "error");
        throw error;
    }
}
