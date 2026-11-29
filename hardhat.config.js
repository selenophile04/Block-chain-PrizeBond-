/** @type import('hardhat/config').HardhatUserConfig */

require("@nomiclabs/hardhat-ethers");

module.exports = {
  solidity: "0.8.20",

    networks: {
    hardhat: {
      // Hardhat 2.28/EDR enforces the Fusaka per-transaction gas cap unless
      // this special local-only value is used.
      blockGasLimit: 0x1fffffffffffff,
      gas: 60000000
    },
    localhost: {
      url: "http://127.0.0.1:8545"
    }
  }
};
