// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract UserRegistration {
    struct Customer {
        string name;
        bytes32 nidOrBcHash;
        address walletAddress;
        bool isRegistered;
    }

    mapping(address => Customer) public customers;
    mapping(bytes32 => bool) public nidOrBcHashExists;
    address[] public customerAddresses;

    event CustomerRegistered(address indexed customerAddress, string name);

    function registerCustomer(string memory _name, bytes32 _nidOrBcHash) public {
        require(!customers[msg.sender].isRegistered, "Already registered");
        require(bytes(_name).length > 0, "Name required");
        require(_nidOrBcHash != bytes32(0), "NID or BC hash required");
        require(!nidOrBcHashExists[_nidOrBcHash], "NID or BC already registered");

        customers[msg.sender] = Customer({
            name: _name,
            nidOrBcHash: _nidOrBcHash,
            walletAddress: msg.sender,
            isRegistered: true
        });

        nidOrBcHashExists[_nidOrBcHash] = true;
        customerAddresses.push(msg.sender);

        emit CustomerRegistered(msg.sender, _name);
    }

    function isCustomerRegistered(address _address) public view returns (bool) {
        return customers[_address].isRegistered;
    }

    function getCustomer(address _address) public view returns (Customer memory) {
        return customers[_address];
    }

    function getTotalCustomers() public view returns (uint256) {
        return customerAddresses.length;
    }
}
