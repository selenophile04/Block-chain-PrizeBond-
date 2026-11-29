let initialized = false;

async function init() {
    const connected = await initWeb3();
    if (!connected) {
        window.location.href = 'index.html';
        return;
    }
    
    await loadContracts();
    
    const deployerStatus = await isDeployer(userAddress);
    if (!deployerStatus) {
        showStatus('You are not the deployer admin!', 'error');
        setTimeout(() => {
            window.location.href = 'index.html';
        }, 2000);
        return;
    }
    
    document.getElementById('walletAddress').textContent = formatAddress(userAddress);
    
    initialized = true;
    
    setupNavbar();
    await loadStats();
    await loadActiveSeries();
    await loadCurrentRate();
    await loadCurrentBondPrice();
}

function setupNavbar() {
    const navBtns = document.querySelectorAll('.nav-btn');
    const pages = document.querySelectorAll('.page');
    
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            navBtns.forEach(b => b.classList.remove('active'));
            pages.forEach(p => p.classList.remove('active'));
            
            btn.classList.add('active');
            const pageName = btn.getAttribute('data-page');
            document.getElementById(pageName + 'Page').classList.add('active');
            
            if (pageName === 'lottery') {
                loadLotteryHistory();
            } else if (pageName === 'fundRefund') {
                loadRefundBalance();
            }
        });
    });
}

async function loadStats() {
    try {
        const totalCustomers = await contracts.BondManagement.getTotalCustomers();
        const totalSeries = await contracts.BondManagement.getTotalSeries();
        const balance = await contracts.BondManagement.getContractBalance();
        const totalSold = await contracts.BondManagement.getTotalBondsSold();
        const remaining = await contracts.BondManagement.getTotalBondsRemaining();
        const daysLeft = await contracts.BondManagement.getDaysUntilNextLottery();
        
        document.getElementById('totalCustomers').textContent = totalCustomers.toString();
        document.getElementById('totalSeries').textContent = totalSeries.toString();
        document.getElementById('contractBalance').textContent = formatBdt(balance);
        document.getElementById('totalSold').textContent = totalSold.toString();
        document.getElementById('remainingBonds').textContent = remaining.toString();
        document.getElementById('nextLottery').textContent = `${daysLeft.toString()} days`;
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

async function loadActiveSeries() {
    try {
        const activeSeries = await contracts.BondManagement.getActiveSeries();
        const activeSeriesList = document.getElementById('activeSeriesList');
        
        if (activeSeries.length === 0) {
            activeSeriesList.innerHTML = '<p class="empty-state">No active bond series</p>';
            return;
        }
        
        activeSeriesList.innerHTML = '';
        for (const seriesId of activeSeries) {
            const series = await contracts.BondManagement.bondSeries(seriesId);
            const available = Number(await contracts.BondManagement.getSeriesAvailable(seriesId));
            const div = document.createElement('div');
            div.className = 'bond-item';
            div.innerHTML = `
                <h4>${series.name}</h4>
                <p>Series ID: ${seriesId.toString()}</p>
                <p>Price: ${formatBdt(series.price)}</p>
                <p>Available: ${available} / ${series.totalAmount.toString()}</p>
                <p>Created: ${new Date(Number(series.createdAt) * 1000).toLocaleDateString()}</p>
            `;
            activeSeriesList.appendChild(div);
        }
    } catch (error) {
        console.error('Error loading active series:', error);
    }
}

async function loadLotteryHistory() {
    try {
        const lotteryIds = await contracts.Lottery.getAllLotteries();
        const lotteryHistoryList = document.getElementById('lotteryHistoryList');
        
        if (lotteryIds.length === 0) {
            lotteryHistoryList.innerHTML = '<p class="empty-state">No lotteries yet</p>';
            return;
        }
        
        lotteryHistoryList.innerHTML = '';
        for (let i = lotteryIds.length - 1; i >= 0; i--) {
            const lotteryId = lotteryIds[i];
            const lottery = await contracts.Lottery.lotteries(lotteryId);
            const div = document.createElement('div');
            div.className = 'lottery-item';
            div.innerHTML = `
                <h4>Lottery #${lotteryId.toString()}</h4>
                <p>Date: ${new Date(Number(lottery.timestamp) * 1000).toLocaleDateString()}</p>
                <button class="btn btn-secondary" onclick="viewLotteryDetails(${lotteryId})">View Details</button>
            `;
            lotteryHistoryList.appendChild(div);
        }
    } catch (error) {
        console.error('Error loading lottery history:', error);
    }
}

async function loadRefundBalance() {
    try {
        const balance = await contracts.BondManagement.getContractBalance();
        document.getElementById('bondBalanceDisplay').textContent = formatBdt(balance);
    } catch (error) {
        console.error('Error loading balance:', error);
    }
}

async function loadCurrentRate() {
    try {
        const rate = await contracts.BondManagement.bdtToEthRate();
        const bdtPerEth = Number(rate) / 100;
        document.getElementById('currentRate').textContent = `1 ETH = BDT ${bdtPerEth.toLocaleString('en-BD')}`;
    } catch (error) {
        console.error('Error loading rate:', error);
    }
}

async function loadCurrentBondPrice() {
    try {
        const price = await contracts.BondManagement.bondPriceInBdt();
        document.getElementById('currentBondPrice').textContent = `BDT ${Number(price).toLocaleString('en-BD')}`;
    } catch (error) {
        console.error('Error loading bond price:', error);
    }
}

// Fund input helper
document.getElementById('fundAmount')?.addEventListener('input', (e) => {
    const bdt = e.target.value;
    if (bdt) {
        const eth = bdt / BDT_RATE;
        document.getElementById('fundInEth').textContent = `≈ ${eth.toFixed(6)} ETH`;
    }
});

// Refund input helper
document.getElementById('refundAmount')?.addEventListener('input', (e) => {
    const bdt = e.target.value;
    if (bdt) {
        const eth = bdt / BDT_RATE;
        document.getElementById('refundInEth').textContent = `≈ ${eth.toFixed(6)} ETH`;
    }
});

// Create all fixed prize bond series
document.getElementById('createSeriesForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (!initialized) return;
    
    const seriesAmount = document.getElementById('seriesAmount').value;
    
    try {
        const batchSize = 12;
        const totalSeries = 84;

        for (let start = 0; start < totalSeries; start += batchSize) {
            const count = Math.min(batchSize, totalSeries - start);
            showStatus(`Creating series ${start + 1}-${start + count} of ${totalSeries}...`, 'info');
            const tx = await contracts.BondManagement.createPrizeBondsBatch(seriesAmount, start, count);
            await tx.wait();
        }

        showStatus(`Created ${seriesAmount} bonds for each of the 84 series!`, 'success');
        document.getElementById('createSeriesForm').reset();
        await loadActiveSeries();
        await loadStats();
    } catch (error) {
        console.error('Error creating series:', error);
        showStatus('Failed to create prize bonds: ' + error.message, 'error');
    }
});

document.getElementById('updateBondPriceForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!initialized) return;

    const newBondPrice = document.getElementById('newBondPrice').value;

    try {
        const tx = await contracts.BondManagement.setBondPriceInBdt(newBondPrice);
        await waitForTransaction(tx, 'Bond price updated successfully!');
        document.getElementById('updateBondPriceForm').reset();
        await loadCurrentBondPrice();
        await loadActiveSeries();
    } catch (error) {
        console.error('Error updating bond price:', error);
        showStatus('Failed to update bond price: ' + error.message, 'error');
    }
});

// Trigger lottery form
document.getElementById('triggerLotteryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (!initialized) return;
    
    const prizeAmounts = [];
    const numberOfWinners = [];
    let totalWinningNumbers = 0;
    
    for (let i = 1; i <= 5; i++) {
        const amount = document.getElementById(`prize${i}Amount`).value;
        const winners = document.getElementById(`prize${i}Winners`).value;
        
        if (amount && winners) {
            const winnerCount = parseInt(winners);
            prizeAmounts.push(bdtToWei(amount));
            numberOfWinners.push(winnerCount);
            totalWinningNumbers += winnerCount;
        }
    }
    
    if (prizeAmounts.length === 0) {
        showStatus('Please enter at least one prize category', 'error');
        return;
    }

    const activeBondNumbers = await contracts.BondManagement.getAllActiveBonds();
    if (activeBondNumbers.length < totalWinningNumbers) {
        showStatus(
            `❌ Cannot trigger lottery: You requested ${totalWinningNumbers} winning numbers, but only ${activeBondNumbers.length} unique active bond number(s) exist. Create and sell more bonds first, or reduce winners.`,
            'error'
        );
        return;
    }

    let requiredPrizeBalance = 0n;
    const fixedSeriesCount = await contracts.BondManagement.FIXED_SERIES_COUNT();
    for (let i = 0; i < prizeAmounts.length; i++) {
        requiredPrizeBalance += prizeAmounts[i] * BigInt(numberOfWinners[i]) * BigInt(fixedSeriesCount);
    }

    const contractBalance = await contracts.BondManagement.getContractBalance();
    if (BigInt(contractBalance) < requiredPrizeBalance) {
        showStatus(
            `❌ Cannot trigger lottery: Contract prize balance is too low. Required: ${formatBdt(requiredPrizeBalance)}. Available: ${formatBdt(contractBalance)}. Fund the contract more or reduce prize amounts/winner counts.`,
            'error'
        );
        return;
    }
    
    try {
        const tx = await contracts.Lottery.triggerLottery(prizeAmounts, numberOfWinners);
        await waitForTransaction(tx, 'Lottery triggered successfully!');
        
        // Get all customers and send announcement
        const totalCustomers = await contracts.BondManagement.getTotalCustomers();
        if (totalCustomers > 0) {
            try {
                const latestId = await contracts.Lottery.getLatestLottery();
                // Get all customer addresses
                const customers = [];
                for (let i = 0; i < totalCustomers; i++) {
                    const customerAddr = await contracts.BondManagement.customerAddresses(i);
                    customers.push(customerAddr);
                }
                
                // Send announcement to all
                const announceTx = await contracts.Notification.sendLotteryAnnouncement(customers, latestId);
                await announceTx.wait();
            } catch (error) {
                console.error('Error sending announcements:', error);
            }
        }
        
        document.getElementById('triggerLotteryForm').reset();
        document.getElementById('prize1Winners').value = '1';
        document.getElementById('prize2Winners').value = '1';
        document.getElementById('prize3Winners').value = '2';
        document.getElementById('prize4Winners').value = '2';
        document.getElementById('prize5Winners').value = '40';
        
        await loadLotteryHistory();
        await loadStats();
    } catch (error) {
        console.error('Error triggering lottery:', error);
        
        if (error.message.includes('Not enough bonds')) {
            showStatus('❌ Cannot trigger lottery: Not enough active bonds for the number of winners specified', 'error');
        } else if (error.message.includes('Insufficient contract balance')) {
            showStatus('❌ Cannot trigger lottery: Contract balance is insufficient for prize payments. Please fund the contract first.', 'error');
        } else if (
            error.message.includes('gas cap') ||
            error.message.includes('run out of gas') ||
            error.message.includes('no data present') ||
            error.message.includes('missing revert data')
        ) {
            showStatus('❌ Cannot trigger lottery: this draw needs more gas than the current Hardhat RPC transaction gas cap allows. Restart Hardhat after raising the gas limit, or reduce the number of prize categories.', 'error');
        } else {
            showStatus('❌ Lottery failed: ' + error.message, 'error');
        }
    }
});

async function viewLotteryDetails(lotteryId) {
    try {
        const modal = document.getElementById('lotteryModal');
        modal.style.display = 'block';
        await renderOfficialLotteryResult(lotteryId, 'lotteryResults');
    } catch (error) {
        console.error('Error viewing lottery:', error);
    }
}

// Fund form
document.getElementById('fundForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (!initialized) return;
    
    const fundAmount = document.getElementById('fundAmount').value;
    
    try {
        const amountWei = bdtToWei(fundAmount);
        const tx = await contracts.BondManagement.fundContract({ value: amountWei });
        await waitForTransaction(tx, 'Contract funded successfully!');
        
        document.getElementById('fundForm').reset();
        document.getElementById('fundInEth').textContent = '';
        await loadStats();
        await loadRefundBalance();
    } catch (error) {
        console.error('Error funding contract:', error);
        showStatus('Failed to fund contract: ' + error.message, 'error');
    }
});

// Refund form
document.getElementById('refundForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (!initialized) return;
    
    const refundAmount = document.getElementById('refundAmount').value;
    
    try {
        const amountWei = bdtToWei(refundAmount);
        
        const balance = await contracts.BondManagement.getContractBalance();
        if (amountWei > balance) {
            showStatus('Insufficient contract balance', 'error');
            return;
        }
        
        const tx = await contracts.BondManagement.withdrawToDeployer(amountWei);
        await waitForTransaction(tx, 'Withdrawal successful!');
        
        document.getElementById('refundForm').reset();
        document.getElementById('refundInEth').textContent = '';
        await loadStats();
        await loadRefundBalance();
    } catch (error) {
        console.error('Error processing withdrawal:', error);
        showStatus('Failed to withdraw: ' + error.message, 'error');
    }
});

// Update rate form
document.getElementById('updateRateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    
    if (!initialized) return;
    
    const newRate = document.getElementById('newRate').value;
    
    try {
        const scaledRate = Math.round(parseFloat(newRate) * 100);
        const tx = await contracts.BondManagement.setBdtRate(scaledRate);
        await waitForTransaction(tx, 'BDT rate updated successfully!');
        
        document.getElementById('updateRateForm').reset();
        await loadCurrentRate();
        await loadStats();
        await loadActiveSeries();
    } catch (error) {
        console.error('Error updating rate:', error);
        showStatus('Failed to update rate: ' + error.message, 'error');
    }
});

// Modal close
document.querySelector('.close').addEventListener('click', () => {
    document.getElementById('lotteryModal').style.display = 'none';
});

window.onclick = (event) => {
    const modal = document.getElementById('lotteryModal');
    if (event.target == modal) {
        modal.style.display = 'none';
    }
};

// Initialize
init();
