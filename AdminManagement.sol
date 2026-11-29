// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract AdminManagement {
    address public deployer;
    mapping(address => bool) public admins;
    address[] public adminAddresses;

    event AdminAdded(address indexed admin);
    event AdminRemoved(address indexed admin);

    constructor() {
        deployer = msg.sender;
        admins[msg.sender] = true;
        adminAddresses.push(msg.sender);
    }

    modifier onlyDeployer() {
        require(msg.sender == deployer, "Only deployer allowed");
        _;
    }

    modifier onlyAdmin() {
        require(admins[msg.sender], "Only admin allowed");
        _;
    }

    function addAdmin(address _admin) public onlyAdmin {
        require(!admins[_admin], "Already admin");
        require(_admin != address(0), "Invalid address");

        admins[_admin] = true;
        adminAddresses.push(_admin);
        emit AdminAdded(_admin);
    }

    function isAdmin(address _wallet) public view returns (bool) {
        return admins[_wallet];
    }

    function isDeployer(address _wallet) public view returns (bool) {
        return _wallet == deployer;
    }

    function getAllAdmins() public view returns (address[] memory) {
        return adminAddresses;
    }
}
