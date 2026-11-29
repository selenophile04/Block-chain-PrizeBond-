// Global variables
let contracts = {};
let provider;
const BDT_RATE = 236367.44;

// Wait for page to load
window.addEventListener('load', async () => {
    console.log('Page loaded, starting initialization...');
    await initializePage();
    setupEventListeners();
});

async function initializePage() {
    try {
        console.log('Step 1: Setting up provider...');
        
        // Try MetaMask first, then fallback to localhost
        if (typeof window.ethereum !== 'undefined') {
            provider = new ethers.BrowserProvider(window.ethereum, 'any');
            console.log('Using MetaMask provider');
        } else {
            provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
            console.log('Using localhost provider');
        }
        
        console.log('Step 2: Checking CONTRACT_ADDRESSES...');
        if (typeof CONTRACT_ADDRESSES === 'undefined') {
            throw new Error('CONTRACT_ADDRESSES not defined - contracts not deployed');
        }
        console.log('CONTRACT_ADDRESSES found:', CONTRACT_ADDRESSES);
        
        console.log('Step 3: Loading contract ABIs...');
        await loadContracts();
        
        console.log('Step 4: Loading lottery data...');
        await loadAllLotteries();
        
        console.log('✅ Initialization complete!');
    } catch (error) {
        console.error('❌ Initialization failed:', error);
        showError('Failed to load. Make sure contracts are deployed and Hardhat node is running.');
    }
}

async function loadContracts() {
    const contractNames = ['BondManagement', 'Lottery', 'Notification'];
    
    for (const name of contractNames) {
        try {
            const response = await fetch(`js/abis/${name}.json?v=${Date.now()}`, { cache: 'no-store' });
            if (!response.ok) {
                throw new Error(`Failed to fetch ${name}.json`);
            }
            const abi = await response.json();
            contracts[name] = new ethers.Contract(
                CONTRACT_ADDRESSES[name],
                abi,
                provider
            );
            console.log(`✅ ${name} contract loaded`);
        } catch (error) {
            console.error(`❌ Failed to load ${name}:`, error);
            throw error;
        }
    }
}

async function loadAllLotteries() {
    try {
        const lotteryIds = await contracts.Lottery.getAllLotteries();
        console.log('Total lotteries:', lotteryIds.length);
        
        if (lotteryIds.length === 0) {
            document.getElementById('latestLotteryResults').innerHTML = 
                '<p class="empty-state">No lottery drawn yet. Check back after admin triggers first lottery.</p>';
            document.getElementById('lotteryHistoryList').innerHTML = 
                '<p class="empty-state">No lottery history</p>';
            return;
        }
        
        // Load latest lottery
        const latestId = lotteryIds[lotteryIds.length - 1];
        await displayLottery(latestId, 'latestLotteryResults', true);
        
        // Load all lotteries in history
        await displayLotteryHistory(lotteryIds);
        
    } catch (error) {
        console.error('Error loading lotteries:', error);
        document.getElementById('latestLotteryResults').innerHTML = 
            '<p class="empty-state">Error loading lotteries. Check console.</p>';
    }
}

async function displayLottery(lotteryId, containerId, showPrizes = false) {
    try {
        const lotteryData = await getOfficialLotteryData(lotteryId);
        const lottery = lotteryData.lottery;
        
        let html = `
            <div class="lottery-result">
                <h3>Lottery #${lotteryId.toString()}</h3>
                <p class="lottery-date">Date: ${new Date(Number(lottery.timestamp) * 1000).toLocaleDateString()}</p>
        `;
        
        if (showPrizes) {
            html += '<div class="lottery-prizes">';
            for (const category of lotteryData.categories) {
                const bdtAmount = weiToBdt(category.amount);
                const winningNumbers = category.winningNumbers.length
                    ? category.winningNumbers.map(number => `<span class="winner-number">#${number.toString().padStart(6, '0')}</span>`).join('')
                    : '<span class="no-winner-number">Not drawn</span>';
                html += `
                    <div class="prize-category">
                        <h4>${category.name}</h4>
                        <p>Prize: ৳${Number(bdtAmount).toLocaleString('en-BD')} BDT</p>
                        <div class="winner-number-list">${winningNumbers}</div>
                    </div>
                `;
            }
            html += '</div>';
        } else {
            html += `<button class="btn btn-secondary" onclick="viewFullLottery(${lotteryId})">View Details</button>`;
        }
        
        html += '</div>';
        document.getElementById(containerId).innerHTML = html;
    } catch (error) {
        console.error(`Error displaying lottery ${lotteryId}:`, error);
    }
}

async function displayLotteryHistory(lotteryIds) {
    const container = document.getElementById('lotteryHistoryList');
    let html = '';
    
    // Show all lotteries, newest first
    for (let i = lotteryIds.length - 1; i >= 0; i--) {
        const lotteryId = lotteryIds[i];
        try {
            const lottery = await contracts.Lottery.lotteries(lotteryId);
            html += `
                <div class="lottery-item">
                    <h4>Lottery #${lotteryId.toString()}</h4>
                    <p>Date: ${new Date(Number(lottery.timestamp) * 1000).toLocaleDateString()}</p>
                    <button class="btn btn-secondary" onclick="viewFullLottery(${lotteryId})">
                        View Results
                    </button>
                </div>
            `;
        } catch (error) {
            console.error(`Error loading lottery ${lotteryId}:`, error);
        }
    }
    
    container.innerHTML = html || '<p class="empty-state">No lotteries found</p>';
}

async function searchBonds(input) {
    const resultsDiv = document.getElementById('searchResults');
    
    if (!input) {
        resultsDiv.innerHTML = '';
        return;
    }
    
    resultsDiv.innerHTML = '<p>Searching...</p>';
    
    let bondNumbers = [];
    
    try {
        // Parse input
        if (input.includes('-')) {
            const [start, end] = input.split('-').map(s => parseInt(s.trim()));
            if (isNaN(start) || isNaN(end) || start > end) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Invalid range. Use format: 1000-1050</p>';
                return;
            }
            if (end - start > 100) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Range too large. Maximum 100 bonds</p>';
                return;
            }
            for (let i = start; i <= end; i++) {
                bondNumbers.push(i);
            }
        } else {
            const num = parseInt(input);
            if (isNaN(num)) {
                resultsDiv.innerHTML = '<p class="empty-state">❌ Please enter a valid number</p>';
                return;
            }
            bondNumbers.push(num);
        }
        
        // Search bonds
        let found = false;
        let html = '<div class="search-results">';
        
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
                                <p><strong>Price:</strong> ৳${Number(weiToBdt(series.price)).toLocaleString('en-BD')} BDT</p>
                                <p><strong>Purchased:</strong> ${purchaseDate.toLocaleDateString()}</p>
                                <p><strong>Status:</strong> ${bond.isActive ? 'Active' : 'Sold'}</p>
                                ${bond.prizeAmount > 0 ? renderPrizeDeduction(bond.prizeAmount, bond.prizeClaimed) : '<p>Not a winner yet</p>'}
                                ${bond.prizeClaimed ? '<p class="claimed-text">Prize Claimed</p>' : ''}
                            </div>
                        `;
                    }
                } catch (err) {
                    // Bond-series pair doesn't exist
                }
            }
        }
        
        html += '</div>';
        
        if (!found) {
            html = `<p class="empty-state">❌ No bonds found. ${bondNumbers.length === 1 ? `Bond #${bondNumbers[0]}` : `Bonds #${bondNumbers[0]}-${bondNumbers[bondNumbers.length-1]}`} not purchased yet.</p>`;
        }
        
        resultsDiv.innerHTML = html;
        
    } catch (error) {
        console.error('Search error:', error);
        resultsDiv.innerHTML = '<p class="empty-state">❌ Search failed. Check console.</p>';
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

async function viewFullLottery(lotteryId) {
    try {
        const modal = document.getElementById('lotteryModal');
        modal.style.display = 'block';
        await renderOfficialLotteryResult(lotteryId, 'lotteryWinners');
    } catch (error) {
        console.error('Error viewing lottery:', error);
    }
}

function weiToBdt(wei) {
    const eth = parseFloat(ethers.formatEther(wei));
    return (eth * BDT_RATE).toFixed(2);
}

function formatBdtAmount(wei) {
    return `৳${Number(weiToBdt(wei)).toLocaleString('en-BD')} BDT`;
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
        <p class="prize-text">${claimed ? 'Claimed Gross Prize' : 'WINNER! Gross Prize'}: ${formatBdtAmount(prizeAmount)}</p>
        <p class="tax-warning">20% tax deducted: ${formatBdtAmount(taxAmount)}</p>
        <p class="net-prize">Net receivable: ${formatBdtAmount(netPrize)}</p>
    `;
}

function showError(message) {
    document.getElementById('latestLotteryResults').innerHTML = 
        `<p class="empty-state">⚠️ ${message}</p>`;
    document.getElementById('lotteryHistoryList').innerHTML = 
        `<p class="empty-state">⚠️ ${message}</p>`;
}

function setupEventListeners() {
    // Search form
    const searchForm = document.getElementById('bondSearchForm');
    if (searchForm) {
        searchForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const input = document.getElementById('bondSearchInput').value.trim();
            searchBonds(input);
        });
    }
    
    // Modal close
    const closeBtn = document.querySelector('.close-lottery');
    if (closeBtn) {
        closeBtn.addEventListener('click', () => {
            document.getElementById('lotteryModal').style.display = 'none';
        });
    }
    
    // Click outside modal
    window.onclick = (event) => {
        const modal = document.getElementById('lotteryModal');
        if (event.target === modal) {
            modal.style.display = 'none';
        }
    };
}
