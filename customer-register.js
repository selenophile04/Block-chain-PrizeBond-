let initialized = false;

async function sha256Hex(value) {
    return ethers.sha256(ethers.toUtf8Bytes(value.trim()));
}

async function init() {
    const connected = await initWeb3();
    if (!connected) {
        showStatus('Please connect MetaMask to register', 'error');
        return;
    }
    
    await loadContracts();
    
    // Check if already registered
    const registered = await contracts.UserRegistration.isCustomerRegistered(userAddress);
    if (registered) {
        showStatus('You are already registered!', 'info');
        setTimeout(() => {
            window.location.href = 'customer-dashboard.html';
        }, 2000);
        return;
    }
    
    initialized = true;
}

document.addEventListener('DOMContentLoaded', () => {
    init();

    document.getElementById('registrationForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        
        if (!initialized) {
            showStatus('Please wait, initializing...', 'info');
            await init();
            if (!initialized) return;
        }
        
        const name = document.getElementById('customerName').value;
        const nidOrBc = document.getElementById('nidOrBc').value;
        
        // Client-side validation
        if (nidOrBc.length !== 10 && nidOrBc.length !== 17) {
            showStatus('NID must be 10 digits or Birth Certificate must be 17 digits', 'error');
            return;
        }
        
        // Check if only digits
        if (!/^\d+$/.test(nidOrBc)) {
            showStatus('NID/BC must contain only digits', 'error');
            return;
        }
        
        try {
            const nidOrBcHash = await sha256Hex(nidOrBc);
            const tx = await contracts.UserRegistration.registerCustomer(name, nidOrBcHash);
            await waitForTransaction(tx, 'Registration successful!');
            
            setTimeout(() => {
                window.location.href = 'customer-dashboard.html';
            }, 2000);
        } catch (error) {
            console.error('Registration error:', error);
            if (error.message.includes('Already registered')) {
                showStatus('You are already registered', 'error');
            } else if (error.message.includes('NID or BC already registered')) {
                showStatus('This NID/BC is already registered to another account', 'error');
            } else {
                showStatus('Registration failed: ' + error.message, 'error');
            }
        }
    });
});
