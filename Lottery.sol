// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./BondManagement.sol";
import "./Notification.sol";

contract Lottery {
    BondManagement public bondContract;
    Notification public notificationContract;
    address public deployer;

    struct PrizeCategory {
        string name;
        uint256 prizeAmount;
        uint256 numberOfWinners;
        uint256[] winningBonds;
    }

    struct LotteryRound {
        uint256 id;
        uint256 timestamp;
        PrizeCategory[] categories;
        bool prizesDistributed;
    }

    uint256 public nextLotteryId = 1;
    mapping(uint256 => LotteryRound) public lotteries;
    mapping(uint256 => mapping(uint256 => PrizeCategory)) public lotteryCategories;
    uint256[] public lotteryIds;

    event LotteryTriggered(uint256 indexed lotteryId, uint256 timestamp);
    event PrizesDistributed(uint256 indexed lotteryId);

    constructor(address payable _bondContract, address _notificationContract) {
        bondContract = BondManagement(_bondContract);
        notificationContract = Notification(_notificationContract);
        deployer = msg.sender;
    }

    modifier onlyDeployer() {
        require(msg.sender == deployer, "Only deployer");
        _;
    }

    function triggerLottery(
        uint256[] memory _prizeAmounts,
        uint256[] memory _numberOfWinners
    ) public onlyDeployer {
        require(_prizeAmounts.length == _numberOfWinners.length, "Arrays length mismatch");
        require(_prizeAmounts.length > 0, "At least one category required");

        uint256[] memory activeBonds = bondContract.getAllActiveBonds();
        
        uint256 totalWinners = 0;
        for (uint256 i = 0; i < _numberOfWinners.length; i++) {
            totalWinners += _numberOfWinners[i];
        }
        require(activeBonds.length >= totalWinners, "Not enough bonds");

        // Check if contract has enough balance
        uint256 totalPrize = 0;
        for (uint256 i = 0; i < _prizeAmounts.length; i++) {
            totalPrize += _prizeAmounts[i] * _numberOfWinners[i] * bondContract.FIXED_SERIES_COUNT();
        }
        require(bondContract.getContractBalance() >= totalPrize, "Insufficient contract balance for prizes");

        lotteries[nextLotteryId].id = nextLotteryId;
        lotteries[nextLotteryId].timestamp = block.timestamp;
        lotteries[nextLotteryId].prizesDistributed = false;

        bool[] memory used = new bool[](activeBonds.length);

        for (uint256 categoryIndex = 0; categoryIndex < _prizeAmounts.length; categoryIndex++) {
            _processCategoryWinners(
                categoryIndex,
                _prizeAmounts[categoryIndex],
                _numberOfWinners[categoryIndex],
                activeBonds,
                used
            );
        }

        // Update last lottery date
        bondContract.updateLastLotteryDate();

        lotteryIds.push(nextLotteryId);
        emit LotteryTriggered(nextLotteryId, block.timestamp);
        nextLotteryId++;
    }

    function _processCategoryWinners(
        uint256 categoryIndex,
        uint256 prizeAmount,
        uint256 numberOfWinners,
        uint256[] memory activeBonds,
        bool[] memory used
    ) internal {
        string memory categoryName;
        if (categoryIndex == 0) categoryName = "First Prize";
        else if (categoryIndex == 1) categoryName = "Second Prize";
        else if (categoryIndex == 2) categoryName = "Third Prize";
        else if (categoryIndex == 3) categoryName = "Fourth Prize";
        else categoryName = "Fifth Prize";

        uint256[] memory winners = new uint256[](numberOfWinners);

        for (uint256 i = 0; i < numberOfWinners; i++) {
            uint256 randomIndex = _findUnusedBond(activeBonds, used, categoryIndex, i);
            used[randomIndex] = true;
            winners[i] = activeBonds[randomIndex];
        }

        lotteryCategories[nextLotteryId][categoryIndex] = PrizeCategory({
            name: categoryName,
            prizeAmount: prizeAmount,
            numberOfWinners: numberOfWinners,
            winningBonds: winners
        });

        _notifyWinners(winners, prizeAmount);
    }

    function _findUnusedBond(
        uint256[] memory activeBonds,
        bool[] memory used,
        uint256 categoryIndex,
        uint256 winnerIndex
    ) internal view returns (uint256) {
        uint256 randomIndex;
        uint256 attempts = 0;
        
        do {
            randomIndex = uint256(keccak256(abi.encodePacked(
                block.timestamp,
                block.prevrandao,
                categoryIndex,
                winnerIndex,
                attempts
            ))) % activeBonds.length;
            attempts++;
        } while (used[randomIndex] && attempts < activeBonds.length * 2);

        if (!used[randomIndex]) {
            return randomIndex;
        }

        for (uint256 i = 0; i < activeBonds.length; i++) {
            uint256 fallbackIndex = (randomIndex + i) % activeBonds.length;
            if (!used[fallbackIndex]) {
                return fallbackIndex;
            }
        }

        revert("No unused bonds");
    }

    function _notifyWinners(uint256[] memory winners, uint256 prizeAmount) internal {
        for (uint256 i = 0; i < winners.length; i++) {
            bondContract.setPrize(winners[i], prizeAmount);

            for (uint256 j = 0; j < bondContract.getTotalSeries(); j++) {
                uint256 seriesId = bondContract.allSeriesIds(j);
                BondManagement.Bond memory bond = bondContract.getBond(winners[i], seriesId);

                if (bond.isActive && bond.prizeAmount > 0) {
                    (,string memory seriesName,,,,,,) = bondContract.bondSeries(seriesId);

                    // Convert Wei to BDT for notification
                    uint256 bdtRate = bondContract.bdtToEthRate();
                    uint256 prizeInBdt = (prizeAmount * bdtRate) / (1 ether * 100);

                    notificationContract.sendBondWinNotification(bond.owner, winners[i], seriesName, prizeInBdt);
                }
            }
        }
    }

    function distributePrizes(uint256 _lotteryId) public onlyDeployer {
        require(lotteries[_lotteryId].id == _lotteryId, "Lottery not found");
        require(!lotteries[_lotteryId].prizesDistributed, "Already distributed");

        lotteries[_lotteryId].prizesDistributed = true;
        emit PrizesDistributed(_lotteryId);
    }

    function getLotteryCategories(uint256 _lotteryId) public view returns (
        string[] memory names,
        uint256[] memory prizeAmounts,
        uint256[] memory numberOfWinners
    ) {
        uint256 categoryCount = 0;
        
        for (uint256 i = 0; i < 10; i++) {
            if (lotteryCategories[_lotteryId][i].numberOfWinners > 0) {
                categoryCount++;
            } else {
                break;
            }
        }

        names = new string[](categoryCount);
        prizeAmounts = new uint256[](categoryCount);
        numberOfWinners = new uint256[](categoryCount);

        for (uint256 i = 0; i < categoryCount; i++) {
            PrizeCategory memory cat = lotteryCategories[_lotteryId][i];
            names[i] = cat.name;
            prizeAmounts[i] = cat.prizeAmount;
            numberOfWinners[i] = cat.numberOfWinners;
        }

        return (names, prizeAmounts, numberOfWinners);
    }

    function getCategoryWinners(uint256 _lotteryId, uint256 _categoryIndex) public view returns (uint256[] memory) {
        return lotteryCategories[_lotteryId][_categoryIndex].winningBonds;
    }

    function getAllLotteries() public view returns (uint256[] memory) {
        return lotteryIds;
    }

    function getLatestLottery() public view returns (uint256) {
        if (lotteryIds.length == 0) return 0;
        return lotteryIds[lotteryIds.length - 1];
    }

    function isPrizeDistributed(uint256 _lotteryId) public view returns (bool) {
        return lotteries[_lotteryId].prizesDistributed;
    }
}
