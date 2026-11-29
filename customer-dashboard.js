let initialized = false;

async function init() {
    const connected = await initWeb3();
    if (!connected) {
        window.location.href = 'index.html';
        return;
    }
    
    await loadContracts();
    
    document.getElementById('walletAddress').textContent = formatAddress(userAddress);
    
    initialized = true;
    
    setupNavbar();
    await loadMyBonds();
    await updateNotificationBadge();
}

function setupNavbar() {
    const navBtns = document.querySelectorAll('.nav-btn');
    const pages = document.querySelectorAll('.page');
    
    navBtns.forEach(btn => {
        btn.addEventListener('click', async () => {
            navBtns.forEach(b => b.classList.remove('active'));
            pages.forEach(p => p.classList.remove('active'));
            
            btn.classList.add('active');
            const pageName = btn.getAttribute('data-page');
            document.getElementById(pageName + 'Page').classList.add('active');
            
            if (pageName === 'buyBond') {
                loadBondSeries();
            } else if (pageName === 'notifications') {
                await loadNotifications();
            } else if (pageName === 'lotteryHistory') {
                loadLotteryHistory();
            } else if (pageName === 'myBonds') {
                loadMyBonds();
            }
        });
    });
}

function getNotificationReadStorageKey() {
    return `prizebond_read_notifications_${userAddress.toLowerCase()}`;
}

function getNotificationId(notification, index) {
    return notification.id ? notification.id.toString() : index.toString();
}

function getLocalReadNotificationIds() {
    try {
        return new Set(JSON.parse(localStorage.getItem(getNotificationReadStorageKey()) || '[]'));
    } catch (error) {
        console.error('Error reading notification status:', error);
        return new Set();
    }
}

function saveLocalReadNotificationIds(readIds) {
    localStorage.setItem(getNotificationReadStorageKey(), JSON.stringify(Array.from(readIds)));
}

function isNotificationRead(notification, index, readIds) {
    return Boolean(notification.isRead) || readIds.has(getNotificationId(notification, index));
}

function markNotificationsAsReadLocally(notifications) {
    const readIds = getLocalReadNotificationIds();
    notifications.forEach((notification, index) => {
        readIds.add(getNotificationId(notification, index));
    });
    saveLocalReadNotificationIds(readIds);
}

async function updateNotificationBadge() {
    try {
        const notifications = await contracts.Notification.getNotifications(userAddress);
        const readIds = getLocalReadNotificationIds();
        const unreadCount = notifications.filter((notification, index) => !isNotificationRead(notification, index, readIds)).length;
        const badge = document.getElementById('notificationBadge');
        
        if (unreadCount > 0) {
            if (!badge) {
                const notifBtn = document.querySelector('[data-page="notifications"]');
                const span = document.createElement('span');
                span.id = 'notificationBadge';
                span.className = 'notification-badge';
                span.textContent = unreadCount.toString();
                notifBtn.appendChild(span);
            } else {
                badge.textContent = unreadCount.toString();
                badge.style.display = 'inline-block';
            }
        } else if (badge) {
            badge.style.display = 'none';
        }
    } catch (error) {
        console.error('Error updating badge:', error);
    }
}

async function loadNotifications() {
    try {
        const notifications = await contracts.Notification.getNotifications(userAddress);
        const notificationList = document.getElementById('notificationList');
        
        if (notifications.length === 0) {
            notificationList.innerHTML = '<p class="empty-state">No notifications</p>';
            return;
        }
        
        notificationList.innerHTML = '';
        const readIds = getLocalReadNotificationIds();
        for (let i = notifications.length - 1; i >= 0; i--) {
            const notif = notifications[i];
            const isRead = isNotificationRead(notif, i, readIds);
            const div = document.createElement('div');
            div.className = `notification-item ${!isRead ? 'unread' : ''}`;
            div.innerHTML = `
                <p><strong>${notif.message}</strong></p>
                <p style="font-size: 12px; color: #999;">${new Date(Number(notif.timestamp) * 1000).toLocaleString()}</p>
            `;
            notificationList.appendChild(div);
        }

        markNotificationsAsReadLocally(notifications);
        await updateNotificationBadge();
    } catch (error) {
        console.error('Error loading notifications:', error);
    }
}

async function loadBondSeries() {
    try {
        const activeSeries = await contracts.BondManagement.getActiveSeries();
        const bondSeriesList = document.getElementById('bondSeriesList');
        
        if (activeSeries.length === 0) {
            bondSeriesList.innerHTML = '<p class="empty-state">No bond series available</p>';
            return;
        }
        
        bondSeriesList.innerHTML = '';
        for (const seriesId of activeSeries) {
            const series = await contracts.BondManagement.bondSeries(seriesId);
            const available = Number(await contracts.BondManagement.getSeriesAvailable(seriesId));
            
            if (available > 0) {
                const div = document.createElement('div');
                div.className = 'bond-item';
                div.innerHTML = `
                    <h4>${series.name}</h4>
                    <p>Price: ${formatBdt(series.price)}</p>
                    <p>Available: ${available} bonds</p>
                    <button class="btn btn-primary" onclick="showBuyModal(${seriesId}, '${series.name}', '${series.price}')">Buy Bonds</button>
                `;
                bondSeriesList.appendChild(div);
            }
        }
    } catch (error) {
        console.error('Error loading bond series:', error);
    }
}

function showBuyModal(seriesId, seriesName, price) {
    const modal = document.getElementById('buyModal');
    const content = document.getElementById('buyModalContent');
    
    content.innerHTML = `
        <h3>${seriesName}</h3>
        <p>Price per bond: ${formatBdt(price)}</p>
        <form id="buyBondForm">
            <div class="form-group">
                <label for="bondQuantity">Quantity</label>
                <input type="number" id="bondQuantity" min="1" value="1" required>
            </div>
            <p>Total Cost: <strong id="totalCost">${formatBdt(price)}</strong></p>
            <button type="submit" class="btn btn-primary">Buy</button>
        </form>
    `;
    
    document.getElementById('bondQuantity').addEventListener('input', (e) => {
        const quantity = parseInt(e.target.value) || 1;
        const total = BigInt(price) * BigInt(quantity);
        document.getElementById('totalCost').textContent = formatBdt(total);
    });
    
    document.getElementById('buyBondForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const quantity = parseInt(document.getElementById('bondQuantity').value);
        await buyBond(seriesId, price, quantity);
        modal.style.display = 'none';
    });
    
    modal.style.display = 'block';
}

async function buyBond(seriesId, pricePerBond, quantity) {
    try {
        const totalPrice = BigInt(pricePerBond) * BigInt(quantity);
        const tx = await contracts.BondManagement.buyBond(seriesId, quantity, { value: totalPrice });
        await waitForTransaction(tx, `${quantity} bond(s) purchased successfully!`);
        await loadMyBonds();
    } catch (error) {
        console.error('Error buying bond:', error);
        showStatus('Failed to buy bond: ' + error.message, 'error');
    }
}

async function loadMyBonds() {
    try {
        const bondNumbers = await contracts.BondManagement.getCustomerBonds(userAddress);
        const bondSeriesIds = await contracts.BondManagement.getCustomerBondSeries(userAddress);
        const myBondsList = document.getElementById('myBondsList');
        
        if (bondNumbers.length === 0) {
            myBondsList.innerHTML = '<p class="empty-state">You don\'t own any bonds</p>';
            return;
        }
        
        const winningBonds = [];
        const bondsBySeries = {};
        
        for (let idx = 0; idx < bondNumbers.length; idx++) {
            const bondNumber = bondNumbers[idx];
            const seriesId = bondSeriesIds[idx];
            const bond = await contracts.BondManagement.bonds(bondNumber, seriesId);
            if (bond.isActive) {
                const series = await contracts.BondManagement.bondSeries(bond.seriesId);
                
                if (bond.prizeAmount > 0) {
                    winningBonds.push({ number: bondNumber, seriesId: seriesId, bond: bond, series: series });
                } else {
                    const seriesKey = bond.seriesId.toString();
                    if (!bondsBySeries[seriesKey]) {
                        bondsBySeries[seriesKey] = { series: series, bonds: [] };
                    }
                    bondsBySeries[seriesKey].bonds.push(Number(bondNumber));
                }
            }
        }
        
        myBondsList.innerHTML = '';
        
        if (winningBonds.length > 0) {
            myBondsList.innerHTML += '<h3 style="color: #27ae60;">🎉 Winning Bonds</h3>';
            
            for (const item of winningBonds) {
                const purchaseDate = new Date(Number(item.bond.purchasedAt) * 1000);
                const div = document.createElement('div');
                div.className = 'bond-item winner-bond';
                
                div.innerHTML = `
                    <h4>Bond #${item.number.toString()}</h4>
                    <p>Series: ${item.series.name}</p>
                    <p>Value: ${formatBdt(item.series.price)}</p>
                    <p>Purchased: ${purchaseDate.toLocaleDateString()}</p>
                    ${renderPrizeDeduction(item.bond.prizeAmount, item.bond.prizeClaimed)}
                    ${!item.bond.prizeClaimed ? 
                        `<button class="btn btn-success" onclick="claimPrize(${item.number}, ${item.seriesId})">Claim Net Prize</button>` :
                        '<p class="claim-status">Claimed</p>'
                    }
                `;
                myBondsList.appendChild(div);
            }
        }
        
        if (Object.keys(bondsBySeries).length > 0) {
            myBondsList.innerHTML += '<h3 style="margin-top: 20px;">My Bonds</h3>';
            
            for (const seriesKey in bondsBySeries) {
                const batch = bondsBySeries[seriesKey];
                const sortedBonds = batch.bonds.sort((a, b) => a - b);
                
                const ranges = [];
                let rangeStart = sortedBonds[0];
                let rangeEnd = sortedBonds[0];
                
                for (let i = 1; i < sortedBonds.length; i++) {
                    if (sortedBonds[i] === rangeEnd + 1) {
                        rangeEnd = sortedBonds[i];
                    } else {
                        ranges.push({ start: rangeStart, end: rangeEnd });
                        rangeStart = sortedBonds[i];
                        rangeEnd = sortedBonds[i];
                    }
                }
                ranges.push({ start: rangeStart, end: rangeEnd });
                
                for (const range of ranges) {
                    const count = range.end - range.start + 1;
                    const div = document.createElement('div');
                    div.className = 'bond-batch';
                    
                    const firstBond = await contracts.BondManagement.bonds(range.start, seriesKey);
                    const purchaseDate = new Date(Number(firstBond.purchasedAt) * 1000);
                    
                    div.innerHTML = `
                        <h4>${batch.series.name}</h4>
                        <p>Bonds: #${range.start} ${range.start !== range.end ? `- #${range.end}` : ''}</p>
                        <p>Total: ${count} bond${count > 1 ? 's' : ''}</p>
                        <p>Value per bond: ${formatBdt(batch.series.price)}</p>
                        <p>Total Value: ${formatBdt(BigInt(batch.series.price) * BigInt(count))}</p>
                        <p>Purchased: ${purchaseDate.toLocaleDateString()}</p>
                        <button class="btn btn-danger" onclick="showSellBatchModal('${seriesKey}', ${count}, ${range.start}, ${range.end})">Sell Bonds</button>
                    `;
                    myBondsList.appendChild(div);
                }
            }
        }
    } catch (error) {
        console.error('Error loading my bonds:', error);
    }
}

async function showSellBatchModal(seriesId, totalBonds, rangeStart, rangeEnd) {
    const modal = document.getElementById('sellModal');
    if (!modal) {
        document.body.innerHTML += `
            <div id="sellModal" class="modal">
                <div class="modal-content">
                    <span class="close-sell">&times;</span>
                    <h2>Sell Bonds</h2>
                    <div id="sellModalContent"></div>
                </div>
            </div>
        `;
        document.querySelector('.close-sell').addEventListener('click', () => {
            document.getElementById('sellModal').style.display = 'none';
        });
    }
    
    const content = document.getElementById('sellModalContent');
    const series = await contracts.BondManagement.bondSeries(seriesId);
    
    content.innerHTML = `
        <p>Bonds #${rangeStart} - #${rangeEnd}</p>
        <p>You have ${totalBonds} bonds</p>
        <p>Price per bond: ${formatBdt(series.price)}</p>
        <form id="sellBondForm">
            <div class="form-group">
                <label for="sellQuantity">Quantity to Sell</label>
                <input type="number" id="sellQuantity" min="1" max="${totalBonds}" value="1" step="1" required>
            </div>
            <p>You will receive: <strong id="sellTotal">${formatBdt(series.price)}</strong></p>
            <button type="submit" class="btn btn-danger">Sell</button>
        </form>
    `;
    
    document.getElementById('sellQuantity').addEventListener('input', (e) => {
        const quantity = parseInt(e.target.value) || 1;
        const total = BigInt(series.price) * BigInt(quantity);
        document.getElementById('sellTotal').textContent = formatBdt(total);
    });
    
    document.getElementById('sellBondForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const quantity = parseInt(document.getElementById('sellQuantity').value);
        await sellBondsFromRange(seriesId, quantity, rangeStart, rangeEnd);
        document.getElementById('sellModal').style.display = 'none';
    });
    
    document.getElementById('sellModal').style.display = 'block';
}

async function sellBondsFromRange(seriesId, quantity, rangeStart, rangeEnd) {
    try {
        const bondsToSell = [];
        
        for (let i = rangeStart; i <= rangeEnd && bondsToSell.length < quantity; i++) {
            const bond = await contracts.BondManagement.bonds(i, seriesId);
            if (bond.isActive && bond.owner.toLowerCase() === userAddress.toLowerCase() && bond.prizeAmount == 0) {
                bondsToSell.push(i);
            }
        }
        
        for (const bondNumber of bondsToSell) {
            const tx = await contracts.BondManagement.sellBond(bondNumber, seriesId);
            await tx.wait();
        }
        
        showStatus(`${bondsToSell.length} bond(s) sold successfully!`, 'success');
        await loadMyBonds();
    } catch (error) {
        console.error('Error selling bonds:', error);
        showStatus('Failed to sell bonds: ' + error.message, 'error');
    }
}

async function claimPrize(bondNumber, seriesId) {
    try {
        const tx = await contracts.BondManagement.claimPrize(bondNumber, seriesId);
        await waitForTransaction(tx, 'Net prize claimed successfully after 20% tax deduction!');
        await loadMyBonds();
    } catch (error) {
        console.error('Error claiming prize:', error);
        showStatus('Failed to claim prize: ' + error.message, 'error');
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
                <button class="btn btn-secondary" onclick="viewLotteryWinners(${lotteryId})">View Winners</button>
            `;
            lotteryHistoryList.appendChild(div);
        }
    } catch (error) {
        console.error('Error loading lottery history:', error);
    }
}

async function viewLotteryWinners(lotteryId) {
    try {
        const modal = document.getElementById('lotteryModal');
        modal.style.display = 'block';
        await renderOfficialLotteryResult(lotteryId, 'lotteryWinners');
    } catch (error) {
        console.error('Error viewing winners:', error);
    }
}

document.querySelector('.close').addEventListener('click', () => {
    document.getElementById('lotteryModal').style.display = 'none';
});

document.querySelector('.close-buy').addEventListener('click', () => {
    document.getElementById('buyModal').style.display = 'none';
});

window.onclick = (event) => {
    const lotteryModal = document.getElementById('lotteryModal');
    const buyModal = document.getElementById('buyModal');
    const sellModal = document.getElementById('sellModal');
    
    if (event.target == lotteryModal) lotteryModal.style.display = 'none';
    if (event.target == buyModal) buyModal.style.display = 'none';
    if (event.target == sellModal) sellModal.style.display = 'none';
};

init();
