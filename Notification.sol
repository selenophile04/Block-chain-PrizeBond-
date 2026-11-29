// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Notification {
    struct UserNotification {
        uint256 id;
        string message;
        uint256 timestamp;
        bool isRead;
    }

    mapping(address => UserNotification[]) public userNotifications;
    uint256 public nextNotificationId = 1;

    event NotificationSent(address indexed user, uint256 notificationId, string message);

    function sendLotteryAnnouncement(address[] memory _customers, uint256 _lotteryId) public {
        string memory message = string(abi.encodePacked("Lottery #", uintToString(_lotteryId), " has been drawn! Check if you won!"));
        
        for (uint256 i = 0; i < _customers.length; i++) {
            userNotifications[_customers[i]].push(UserNotification({
                id: nextNotificationId,
                message: message,
                timestamp: block.timestamp,
                isRead: false
            }));
            
            emit NotificationSent(_customers[i], nextNotificationId, message);
            nextNotificationId++;
        }
    }

    function sendBondWinNotification(address _user, uint256 _bondNumber, string memory _seriesName, uint256 /* _prizeAmountBdt */) public {
        string memory message = string(abi.encodePacked(
            "Congratulations! Your Bond #", 
            uintToString(_bondNumber), 
            " (", 
            _seriesName, 
            ") has won a prize!"
        ));

        userNotifications[_user].push(UserNotification({
            id: nextNotificationId,
            message: message,
            timestamp: block.timestamp,
            isRead: false
        }));

        emit NotificationSent(_user, nextNotificationId, message);
        nextNotificationId++;
    }

    function getNotifications(address _user) public view returns (UserNotification[] memory) {
        return userNotifications[_user];
    }

    function markAsRead(uint256 _notificationIndex) public {
        require(_notificationIndex < userNotifications[msg.sender].length, "Invalid index");
        userNotifications[msg.sender][_notificationIndex].isRead = true;
    }

    function getUnreadCount(address _user) public view returns (uint256) {
        uint256 count = 0;
        for (uint256 i = 0; i < userNotifications[_user].length; i++) {
            if (!userNotifications[_user][i].isRead) {
                count++;
            }
        }
        return count;
    }

    function uintToString(uint256 _i) internal pure returns (string memory) {
        if (_i == 0) {
            return "0";
        }
        uint256 j = _i;
        uint256 len;
        while (j != 0) {
            len++;
            j /= 10;
        }
        bytes memory bstr = new bytes(len);
        uint256 k = len;
        while (_i != 0) {
            k = k - 1;
            uint8 temp = (48 + uint8(_i - _i / 10 * 10));
            bytes1 b1 = bytes1(temp);
            bstr[k] = b1;
            _i /= 10;
        }
        return string(bstr);
    }
}
