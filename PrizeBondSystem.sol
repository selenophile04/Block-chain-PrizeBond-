// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./AdminManagement.sol";

contract PrizeBondSystem {
    AdminManagement public adminContract;
    address payable public bondContractAddress;

    event Refunded(address indexed to, uint256 amount);

    constructor(address _adminContract, address payable _bondContract) {
        adminContract = AdminManagement(_adminContract);
        bondContractAddress = _bondContract;
    }

    modifier onlyDeployer() {
        require(adminContract.isDeployer(msg.sender), "Only deployer");
        _;
    }

    function refundContract(uint256 _amount) public onlyDeployer {
        require(_amount <= bondContractAddress.balance, "Insufficient contract balance");
        
        // Transfer from this contract if it has balance
        if (address(this).balance >= _amount) {
            payable(msg.sender).transfer(_amount);
            emit Refunded(msg.sender, _amount);
        } else {
            revert("Refund not available from this contract");
        }
    }

    function fundContract() public payable onlyDeployer {
        // Allow deployer to fund this contract
    }

    function getBalance() public view returns (uint256) {
        return address(this).balance;
    }

    function getBondContractBalance() public view returns (uint256) {
        return bondContractAddress.balance;
    }

    receive() external payable {}
}
