// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract BondManagement {
    address public deployer;

    struct BondSeries {
        uint256 id;
        string name;
        uint256 price;
        uint256 totalAmount;
        uint256 soldAmount;
        uint256 issuedAmount;
        bool isActive;
        uint256 createdAt;
    }

    struct Bond {
        uint256 bondNumber;
        uint256 seriesId;
        address owner;
        bool isActive;
        uint256 purchasedAt;
        uint256 prizeAmount;
        uint256 taxAmount;
        uint256 netPrizeAmount;
        bool prizeClaimed;
    }

    uint256 public nextSeriesId = 1;
    uint256 public nextBondNumber = 1000;
    uint256 public bondPriceInBdt = 100;
    uint256 public bdtToEthRate = 23636744; // 1 ETH = 236,367.44 BDT (stored as integer: rate * 100)
    uint256 public lastLotteryDate;
    uint256 public constant LOTTERY_INTERVAL = 90 days; // 3 months
    uint256 public constant FIXED_SERIES_COUNT = 84;
    uint256 public constant TAX_BASIS_POINTS = 2000; // 20%
    uint256 public constant BASIS_POINTS = 10000;
    uint256 public constant MIN_LOTTERY_HOLD_PERIOD = 60 days; // 2 months
    bool public enforceLotteryHoldPeriod = false; // Set true when the 2-month lottery rule should be active.

    mapping(uint256 => BondSeries) public bondSeries;
    mapping(bytes32 => uint256) public seriesIdByName;
    mapping(uint256 => mapping(uint256 => Bond)) public bonds;
    mapping(address => uint256[]) public customerBonds;
    mapping(address => uint256[]) public customerBondSeries;
    mapping(address => bool) public customers;
    mapping(uint256 => uint256) public activeBondNumberCount;
    mapping(uint256 => bool) public bondNumberSeen;
    
    uint256[] public allSeriesIds;
    uint256[] public allBondNumbers;
    address[] public customerAddresses;

    event BondSeriesCreated(uint256 indexed seriesId, string name, uint256 price, uint256 totalAmount);
    event BondSeriesSupplyAdded(uint256 indexed seriesId, string name, uint256 addedAmount, uint256 totalAmount);
    event BondPurchased(uint256 indexed bondNumber, uint256 seriesId, address indexed owner);
    event BondSold(uint256 indexed bondNumber, uint256 seriesId, address indexed owner);
    event PrizeSet(uint256 indexed bondNumber, uint256 prizeAmount);
    event PrizeClaimed(
        uint256 indexed bondNumber,
        uint256 seriesId,
        address indexed owner,
        uint256 grossAmount,
        uint256 taxAmount,
        uint256 netAmount
    );
    event Withdrawn(address indexed to, uint256 amount);
    event Funded(address indexed from, uint256 amount);
    event BdtRateUpdated(uint256 newRate);
    event BondPriceUpdated(uint256 newPriceInBdt);
    event LotteryHoldPeriodEnforcementUpdated(bool enabled);

    constructor() {
        deployer = msg.sender;
        lastLotteryDate = block.timestamp;
    }

    modifier onlyDeployer() {
        require(msg.sender == deployer, "Only deployer");
        _;
    }

    function createBondSeries(string memory _name, uint256 _priceInBdt, uint256 _totalAmount) public onlyDeployer {
        require(bytes(_name).length > 0, "Name required");
        require(_priceInBdt > 0, "Price must be > 0");
        require(_totalAmount > 0, "Total amount must be > 0");

        uint256 priceInWei = (_priceInBdt * 1 ether * 100) / bdtToEthRate;
        bytes32 nameKey = keccak256(bytes(_name));
        require(seriesIdByName[nameKey] == 0, "Series already exists");

        bondSeries[nextSeriesId] = BondSeries({
            id: nextSeriesId,
            name: _name,
            price: priceInWei,
            totalAmount: _totalAmount,
            soldAmount: 0,
            issuedAmount: 0,
            isActive: true,
            createdAt: block.timestamp
        });

        allSeriesIds.push(nextSeriesId);
        seriesIdByName[nameKey] = nextSeriesId;
        emit BondSeriesCreated(nextSeriesId, _name, priceInWei, _totalAmount);
        nextSeriesId++;
    }

    function createPrizeBonds(uint256 _amountPerSeries) public onlyDeployer {
        createPrizeBondsBatch(_amountPerSeries, 0, FIXED_SERIES_COUNT);
    }

    function createPrizeBondsBatch(uint256 _amountPerSeries, uint256 _startIndex, uint256 _count) public onlyDeployer {
        require(_amountPerSeries > 0, "Amount must be > 0");
        require(_startIndex < FIXED_SERIES_COUNT, "Invalid start index");
        require(_count > 0, "Count must be > 0");
        require(_startIndex + _count <= FIXED_SERIES_COUNT, "Batch exceeds series count");

        uint256 priceInWei = _bdtToWei(bondPriceInBdt);

        for (uint256 i = _startIndex; i < _startIndex + _count; i++) {
            string memory seriesName = getFixedSeriesName(i);
            bytes32 nameKey = keccak256(bytes(seriesName));
            uint256 seriesId = seriesIdByName[nameKey];

            if (seriesId == 0) {
                bondSeries[nextSeriesId] = BondSeries({
                    id: nextSeriesId,
                    name: seriesName,
                    price: priceInWei,
                    totalAmount: _amountPerSeries,
                    soldAmount: 0,
                    issuedAmount: 0,
                    isActive: true,
                    createdAt: block.timestamp
                });

                allSeriesIds.push(nextSeriesId);
                seriesIdByName[nameKey] = nextSeriesId;
                emit BondSeriesCreated(nextSeriesId, seriesName, priceInWei, _amountPerSeries);
                nextSeriesId++;
            } else {
                bondSeries[seriesId].totalAmount += _amountPerSeries;
                emit BondSeriesSupplyAdded(
                    seriesId,
                    seriesName,
                    _amountPerSeries,
                    bondSeries[seriesId].totalAmount
                );
            }
        }
    }

    function setBondPriceInBdt(uint256 _newPriceInBdt) public onlyDeployer {
        require(_newPriceInBdt > 0, "Price must be > 0");
        bondPriceInBdt = _newPriceInBdt;
        uint256 priceInWei = _bdtToWei(_newPriceInBdt);

        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            if (bondSeries[allSeriesIds[i]].isActive) {
                bondSeries[allSeriesIds[i]].price = priceInWei;
            }
        }

        emit BondPriceUpdated(_newPriceInBdt);
    }

    function getFixedSeriesNames() public pure returns (string[] memory) {
        string[] memory names = new string[](FIXED_SERIES_COUNT);
        for (uint256 i = 0; i < FIXED_SERIES_COUNT; i++) {
            names[i] = getFixedSeriesName(i);
        }
        return names;
    }

    function getFixedSeriesName(uint256 _index) public pure returns (string memory) {
        require(_index < FIXED_SERIES_COUNT, "Invalid series index");

        if (_index < 26) {
            bytes1 letter = _letter(_index);
            return string(abi.encodePacked(letter, letter));
        }

        if (_index < 51) {
            return string(abi.encodePacked(bytes1("A"), _letter(_index - 25)));
        }

        if (_index < 76) {
            uint256 offset = _index - 51;
            uint256 letterIndex = offset < 1 ? 0 : offset + 1;
            return string(abi.encodePacked(bytes1("B"), _letter(letterIndex)));
        }

        uint256 cOffset = _index - 76;
        uint256 cLetterIndex = cOffset < 2 ? cOffset : cOffset + 1;
        return string(abi.encodePacked(bytes1("C"), _letter(cLetterIndex)));
    }

    function _letter(uint256 _index) internal pure returns (bytes1) {
        return bytes1(uint8(65 + _index));
    }

    function _bdtToWei(uint256 _amountInBdt) internal view returns (uint256) {
        return (_amountInBdt * 1 ether * 100) / bdtToEthRate;
    }

    function buyBond(uint256 _seriesId, uint256 _quantity) public payable {
        require(bondSeries[_seriesId].isActive, "Series not active");
        require(_quantity > 0, "Quantity must be > 0");
        
        uint256 available = bondSeries[_seriesId].totalAmount - bondSeries[_seriesId].issuedAmount;
        require(_quantity <= available, "Not enough bonds available");
        
        uint256 totalPrice = bondSeries[_seriesId].price * _quantity;
        require(msg.value == totalPrice, "Incorrect payment");

        // Register customer if first time
        if (!customers[msg.sender]) {
            customers[msg.sender] = true;
            customerAddresses.push(msg.sender);
        }

        for (uint256 i = 0; i < _quantity; i++) {
            uint256 bondNumber = nextBondNumber + bondSeries[_seriesId].issuedAmount;
            bonds[bondNumber][_seriesId] = Bond({
                bondNumber: bondNumber,
                seriesId: _seriesId,
                owner: msg.sender,
                isActive: true,
                purchasedAt: block.timestamp,
                prizeAmount: 0,
                taxAmount: 0,
                netPrizeAmount: 0,
                prizeClaimed: false
            });

            customerBonds[msg.sender].push(bondNumber);
            customerBondSeries[msg.sender].push(_seriesId);

            if (!bondNumberSeen[bondNumber]) {
                bondNumberSeen[bondNumber] = true;
                allBondNumbers.push(bondNumber);
            }

            activeBondNumberCount[bondNumber]++;
            bondSeries[_seriesId].issuedAmount++;

            emit BondPurchased(bondNumber, _seriesId, msg.sender);
        }
        
        bondSeries[_seriesId].soldAmount += _quantity;
    }

    function sellBond(uint256 _bondNumber, uint256 _seriesId) public {
        Bond storage bond = bonds[_bondNumber][_seriesId];
        require(bond.owner == msg.sender, "Not bond owner");
        require(bond.isActive, "Bond not active");
        require(bond.prizeAmount == 0, "Cannot sell winning bond");

        bond.isActive = false;
        uint256 refundAmount = bondSeries[_seriesId].price;
        
        bondSeries[_seriesId].soldAmount -= 1;
        activeBondNumberCount[_bondNumber] -= 1;

        payable(msg.sender).transfer(refundAmount);
        emit BondSold(_bondNumber, _seriesId, msg.sender);
    }

    function setLotteryHoldPeriodEnforced(bool _enabled) public onlyDeployer {
        enforceLotteryHoldPeriod = _enabled;
        emit LotteryHoldPeriodEnforcementUpdated(_enabled);
    }

    function isBondLotteryEligible(uint256 _bondNumber, uint256 _seriesId) public view returns (bool) {
        Bond memory bond = bonds[_bondNumber][_seriesId];
        if (!bond.isActive) {
            return false;
        }

        if (!enforceLotteryHoldPeriod) {
            return true;
        }

        return block.timestamp >= bond.purchasedAt + MIN_LOTTERY_HOLD_PERIOD;
    }

    function isBondNumberLotteryEligible(uint256 _bondNumber) public view returns (bool) {
        if (activeBondNumberCount[_bondNumber] == 0) {
            return false;
        }

        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            if (isBondLotteryEligible(_bondNumber, allSeriesIds[i])) {
                return true;
            }
        }

        return false;
    }

    function setPrize(uint256 _bondNumber, uint256 _prizeAmount) public {
        require(isBondNumberLotteryEligible(_bondNumber), "Bond number not lottery eligible");

        uint256 taxAmount = calculatePrizeTax(_prizeAmount);
        uint256 netPrizeAmount = _prizeAmount - taxAmount;
        uint256 awardedCount = 0;

        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            uint256 seriesId = allSeriesIds[i];
            if (isBondLotteryEligible(_bondNumber, seriesId)) {
                bonds[_bondNumber][seriesId].prizeAmount = _prizeAmount;
                bonds[_bondNumber][seriesId].taxAmount = taxAmount;
                bonds[_bondNumber][seriesId].netPrizeAmount = netPrizeAmount;
                awardedCount++;
            }
        }

        require(awardedCount > 0, "No eligible bonds for prize");

        emit PrizeSet(_bondNumber, _prizeAmount);
    }

    function calculatePrizeTax(uint256 _prizeAmount) public pure returns (uint256) {
        return (_prizeAmount * TAX_BASIS_POINTS) / BASIS_POINTS;
    }

    function calculateNetPrize(uint256 _prizeAmount) public pure returns (uint256) {
        return _prizeAmount - calculatePrizeTax(_prizeAmount);
    }

    function claimPrize(uint256 _bondNumber, uint256 _seriesId) public {
        Bond storage bond = bonds[_bondNumber][_seriesId];
        require(bond.owner == msg.sender, "Not bond owner");
        require(bond.prizeAmount > 0, "No prize to claim");
        require(!bond.prizeClaimed, "Prize already claimed");

        uint256 grossAmount = bond.prizeAmount;
        uint256 taxAmount = bond.taxAmount;
        uint256 netAmount = bond.netPrizeAmount;
        bond.prizeClaimed = true;

        payable(msg.sender).transfer(netAmount);
        emit PrizeClaimed(_bondNumber, _seriesId, msg.sender, grossAmount, taxAmount, netAmount);
    }

    function withdrawToDeployer(uint256 _amount) public onlyDeployer {
        require(_amount <= address(this).balance, "Insufficient balance");
        payable(msg.sender).transfer(_amount);
        emit Withdrawn(msg.sender, _amount);
    }

    function fundContract() public payable onlyDeployer {
        require(msg.value > 0, "Must send ETH");
        emit Funded(msg.sender, msg.value);
    }

    function setBdtRate(uint256 _newRate) public onlyDeployer {
        require(_newRate > 0, "Rate must be > 0");
        bdtToEthRate = _newRate;
        emit BdtRateUpdated(_newRate);
    }

    function updateLastLotteryDate() public {
        lastLotteryDate = block.timestamp;
    }

    function getNextLotteryDate() public view returns (uint256) {
        return lastLotteryDate + LOTTERY_INTERVAL;
    }

    function getDaysUntilNextLottery() public view returns (uint256) {
        uint256 nextDate = getNextLotteryDate();
        if (block.timestamp >= nextDate) {
            return 0;
        }
        return (nextDate - block.timestamp) / 1 days;
    }

    function getTotalBondsSold() public view returns (uint256) {
        uint256 total = 0;
        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            total += bondSeries[allSeriesIds[i]].soldAmount;
        }
        return total;
    }

    function getTotalBondsRemaining() public view returns (uint256) {
        uint256 total = 0;
        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            if (bondSeries[allSeriesIds[i]].isActive) {
                total += bondSeries[allSeriesIds[i]].totalAmount - bondSeries[allSeriesIds[i]].issuedAmount;
            }
        }
        return total;
    }

    function getActiveSeries() public view returns (uint256[] memory) {
        uint256 count = 0;
        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            if (bondSeries[allSeriesIds[i]].isActive) {
                count++;
            }
        }

        uint256[] memory activeSeries = new uint256[](count);
        uint256 index = 0;
        for (uint256 i = 0; i < allSeriesIds.length; i++) {
            if (bondSeries[allSeriesIds[i]].isActive) {
                activeSeries[index] = allSeriesIds[i];
                index++;
            }
        }

        return activeSeries;
    }

    function getCustomerBonds(address _customer) public view returns (uint256[] memory) {
        return customerBonds[_customer];
    }

    function getCustomerBondSeries(address _customer) public view returns (uint256[] memory) {
        return customerBondSeries[_customer];
    }

    function getBond(uint256 _bondNumber, uint256 _seriesId) public view returns (Bond memory) {
        return bonds[_bondNumber][_seriesId];
    }

    function getSeriesAvailable(uint256 _seriesId) public view returns (uint256) {
        return bondSeries[_seriesId].totalAmount - bondSeries[_seriesId].issuedAmount;
    }

    function getTotalSeries() public view returns (uint256) {
        return allSeriesIds.length;
    }

    function getTotalCustomers() public view returns (uint256) {
        return customerAddresses.length;
    }

    function getContractBalance() public view returns (uint256) {
        return address(this).balance;
    }

    function getAllActiveBonds() public view returns (uint256[] memory) {
        uint256 count = 0;
        for (uint256 i = 0; i < allBondNumbers.length; i++) {
            if (isBondNumberLotteryEligible(allBondNumbers[i])) {
                count++;
            }
        }

        uint256[] memory activeBonds = new uint256[](count);
        uint256 index = 0;
        for (uint256 i = 0; i < allBondNumbers.length; i++) {
            if (isBondNumberLotteryEligible(allBondNumbers[i])) {
                activeBonds[index] = allBondNumbers[i];
                index++;
            }
        }

        return activeBonds;
    }

    receive() external payable {}
}
