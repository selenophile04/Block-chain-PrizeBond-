let contracts = {};
let provider;

async function init() {
    // Load contracts without wallet connection (read-only)
    if (typeof window.ethereum !== 'undefined') {
        provider = new ethers.BrowserProvider(window.ethereum);
    } else {
        provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
    }
    
    await loadContractsReadOnly();
    await loadLatestLottery();
    await loadPreviousLotteries();
}

async function loadContracts() {
    try {
        // Get signer for write operations
        const signer = await provider.getSigner();
        const contractNames = ['BondManagement', 'Lottery', 'Notification'];
        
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
        return false;
    }
}

async function loadContractsReadOnly() {
    try {
        const contractNames = ['BondManagement', 'Lottery', 'Notification'];
        
        for (const name of contractNames) {
            const response = await fetch(`js/abis/${name}.json?v=${Date.now()}`, { cache: 'no-store' });
            const abi = await response.json();
            contracts[name] = new ethers.Contract(
                CONTRACT_ADDRESSES[name],
                abi,
                provider
            );
        }
    } catch (error) {
        console.error("Error loading contracts:", error);
    }
}

async function loadLatestLottery() {
    try {
        const latestId = await contracts.Lottery.getLatestLottery();
        
        if (latestId == 0) {
            document.getElementById('latestLotteryResults').innerHTML = 
                '<p class="empty-state">No lottery drawn yet. Check back soon!</p>';
            return;
        }
        
        const [names, amounts, winners] = await contracts.Lottery.getLotteryCategories(latestId);
        const lottery = await contracts.Lottery.lotteries(latestId);
        
        let html = `
            <h3>Lottery #${latestId.toString()}</h3>
            <p>Date: ${new Date(Number(lottery.timestamp) * 1000).toLocaleDateString()}</p>
            <div class="lottery-prizes">
        `;
        
        for (let i = 0; i < names.length; i++) {
            html += `
                <div class="prize-category">
                    <h4>${names[i]}</h4>
                    <p>Prize: ${formatBdt(amounts[i])}</p>
                    <p>Winners: ${winners[i].toString()}</p>
                    <button class="btn btn-secondary" onclick="viewLotteryWinners(${latestId}, ${i})">
                        View Winners
                    </button>
                </div>
            `;
        }
        
        html += '</div>';
        document.getElementById('latestLotteryResults').innerHTML = html;
    } catch (error) {
        console.error('Error loading latest lottery:', error);
        document.getElementById('latestLotteryResults').innerHTML = 
            '<p class="empty-state">Error loading lottery results</p>';
    }
}

async function loadPreviousLotteries() {
    try {
        const lotteryIds = await contracts.Lottery.getAllLotteries();
        const previousDiv = document.getElementById('previousLotteries');
        
        if (lotteryIds.length <= 1) {
            previousDiv.innerHTML = '<p class="empty-state">No previous lotteries</p>';
            return;
        }
        
        let html = '';
        // Show last 5 lotteries (excluding the latest one)
        for (let i = lotteryIds.length - 2; i >= Math.max(0, lotteryIds.length - 6); i--) {
            const lotteryId = lotteryIds[i];
            const lottery = await contracts.Lottery.lotteries(lotteryId);
            
            html += `
                <div class="lottery-item">
                    <h4>Lottery #${lotteryId.toString()}</h4>
                    <p>Date: ${new Date(Number(lottery.timestamp) * 1000).toLocaleDateString()}</p>
                    <button class="btn btn-secondary" onclick="viewLotteryDetails(${lotteryId})">
                        View Results
                    </button>
                </div>
            `;
        }
        
        previousDiv.innerHTML = html;
    } catch (error) {
        console.error('Error loading previous lotteries:', error);
    }
}

// Bond Search
function setupBondSearch() {
    const searchForm = document.getElementById('bondSearchForm');
    if (searchForm) {
        searchForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const input = document.getElementById('bondSearchInput').value.trim();
            await searchBonds(input);
        });
    }
}

async function searchBonds(input) {
    const resultsDiv = document.getElementById('searchResults');
    
    if (!input) {
        resultsDiv.innerHTML = '<p class="empty-state">Please enter a bond number or range (e.g., 1005 or 1000-1050)</p>';
        return;
    }
    
    resultsDiv.innerHTML = '<p>Searching...</p>';
    
    let bondNumbers = [];
    
    try {
        if (input.includes('-')) {
            // Range search
            const parts = input.split('-');
            const start = parseInt(parts[0].trim());
            const end = parseInt(parts[1].trim());
            
            if (isNaN(start) || isNaN(end)) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Invalid range format. Use numbers only (e.g., 1000-1050)</p>';
                return;
            }
            
            if (start > end) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Invalid range. Start number must be less than end number</p>';
                return;
            }
            
            if (end - start > 100) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Range too large. Maximum 100 bonds at a time</p>';
                return;
            }
            
            for (let i = start; i <= end; i++) {
                bondNumbers.push(i);
            }
        } else {
            // Single number
            const num = parseInt(input);
            if (isNaN(num)) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Please enter a valid bond number</p>';
                return;
            }
            bondNumbers.push(num);
        }
        
        let html = '<div class="search-results">';
        let found = false;
        
        const activeSeries = await contracts.BondManagement.getActiveSeries();

        for (const bondNum of bondNumbers) {
            for (const seriesId of activeSeries) {
                try {
                    const bond = await contracts.BondManagement.bonds(bondNum, seriesId);

                    if (bond.owner !== '0x0000000000000000000000000000000000000000') {
                        found = true;
                        const series = await contracts.BondManagement.bondSeries(seriesId);
                        const purchaseDate = new Date(Number(bond.purchasedAt) * 1000);

                        html += `
                            <div class="bond-result ${bond.prizeAmount > 0 ? 'winner' : ''}">
                                <h4>Bond #${bondNum} - ${series.name}</h4>
                                <p>Price: ${formatBdt(series.price)}</p>
                                <p>Purchased: ${purchaseDate.toLocaleDateString()}</p>
                                <p>Status: ${bond.isActive ? 'Active' : 'Sold'}</p>
                                ${bond.prizeAmount > 0 ? renderPrizeDeduction(bond.prizeAmount, bond.prizeClaimed) : '<p>Not a winner yet</p>'}
                                ${bond.prizeClaimed ? '<p class="claimed-text">Prize Claimed</p>' : ''}
                            </div>
                        `;
                    }
                } catch (error) {
                    // Bond-series pair doesn't exist, skip
                }
            }
        }
        
        html += '</div>';
        
        if (!found) {
            if (bondNumbers.length === 1) {
                html = `<p class="empty-state">❌ Bond #${bondNumbers[0]} does not exist yet. Bonds start from #1000.</p>`;
            } else {
                html = `<p class="empty-state">❌ No bonds found in range ${bondNumbers[0]}-${bondNumbers[bondNumbers.length - 1]}. Try searching after admin creates bond series.</p>`;
            }
        }
        
        resultsDiv.innerHTML = html;
        
    } catch (error) {
        console.error('Search error:', error);
        resultsDiv.innerHTML = '<p class="empty-state">❌ Error searching bonds. Please make sure contracts are deployed.</p>';
    }
}

async function viewLotteryWinners(lotteryId, categoryIndex) {
    try {
        const modal = document.getElementById('lotteryModal');
        modal.style.display = 'block';
        await renderOfficialLotteryResult(lotteryId, 'lotteryWinners');
    } catch (error) {
        console.error('Error viewing winners:', error);
    }
}

async function viewLotteryDetails(lotteryId) {
    try {
        const modal = document.getElementById('lotteryModal');
        modal.style.display = 'block';
        await renderOfficialLotteryResult(lotteryId, 'lotteryWinners');
    } catch (error) {
        console.error('Error viewing lottery:', error);
    }
}

// Setup event listeners after DOM is loaded
function setupEventListeners() {
    // Bond search form
    setupBondSearch();
    
    // Login button
    const loginBtn = document.getElementById('loginBtn');
    if (loginBtn) {
        loginBtn.addEventListener('click', () => {
            document.getElementById('loginModal').style.display = 'block';
        });
    }

    // Admin login
    const adminLoginBtn = document.getElementById('adminLoginBtn');
    if (adminLoginBtn) {
        adminLoginBtn.addEventListener('click', async () => {
            try {
                const connected = await initWeb3();
                if (!connected) {
                    showStatus('Please connect MetaMask', 'error');
                    return;
                }
                
                await loadContracts();
                const deployer = await isDeployer(userAddress);
                
                if (deployer) {
                    window.location.href = 'admin-dashboard.html';
                } else {
                    showStatus('You are not the deployer admin', 'error');
                }
            } catch (error) {
                console.error('Admin login error:', error);
                showStatus('Login failed: ' + error.message, 'error');
            }
        });
    }

    // Customer login
    const customerLoginBtn = document.getElementById('customerLoginBtn');
    if (customerLoginBtn) {
        customerLoginBtn.addEventListener('click', async () => {
            try {
                const connected = await initWeb3();
                if (!connected) {
                    showStatus('Please connect MetaMask', 'error');
                    return;
                }
                
                await loadContracts();
                window.location.href = 'customer-dashboard.html';
            } catch (error) {
                console.error('Customer login error:', error);
                showStatus('Login failed: ' + error.message, 'error');
            }
        });
    }

    // Modal close handlers
    const closeBtn = document.querySelector('.close');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            document.getElementById('loginModal').style.display = 'none';
        });
    }

    const closeLotteryBtn = document.querySelector('.close-lottery');
    if (closeLotteryBtn) {
        closeLotteryBtn.addEventListener('click', () => {
            document.getElementById('lotteryModal').style.display = 'none';
        });
    }

    // Click outside modal to close
    window.onclick = (event) => {
        const loginModal = document.getElementById('loginModal');
        const lotteryModal = document.getElementById('lotteryModal');
        
        if (event.target == loginModal) {
            loginModal.style.display = 'none';
        }
        if (event.target == lotteryModal) {
            lotteryModal.style.display = 'none';
        }
    };
}

// Initialize on page load
window.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    init();
});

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
        <p class="prize-text">${claimed ? 'Prize Claimed' : 'WINNER! Gross Prize'}: ${formatBdt(prizeAmount)}</p>
        <p class="tax-warning">20% tax deducted: ${formatBdt(taxAmount)}</p>
        <p class="net-prize">Net receivable: ${formatBdt(netPrize)}</p>
    `;
}
