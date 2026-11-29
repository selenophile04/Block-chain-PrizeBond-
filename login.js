document.addEventListener('DOMContentLoaded', () => {
    // Admin Login
    document.getElementById('adminLoginBtn').addEventListener('click', async () => {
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

    // Customer Login
    document.getElementById('customerLoginBtn').addEventListener('click', async () => {
        try {
            const connected = await initWeb3();
            if (!connected) {
                showStatus('Please connect MetaMask', 'error');
                return;
            }
            
            await loadContracts();
            
            // Check registration in the registration contract, not purchase history.
            const registered = await contracts.UserRegistration.isCustomerRegistered(userAddress);
            if (!registered) {
                showStatus('You are not registered. Please register first.', 'error');
                setTimeout(() => {
                    window.location.href = 'customer-register.html';
                }, 2000);
                return;
            }
            
            window.location.href = 'customer-dashboard.html';
        } catch (error) {
            console.error('Customer login error:', error);
            showStatus('Login failed: ' + error.message, 'error');
        }
    });
});
