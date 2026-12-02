// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import { ISystemContract } from "../lib-omni/src/interfaces/ISystemContract.sol";
import { AbstractReactive } from "../lib-omni/src/base/AbstractReactive.sol";

/// @title AutoGuardReactiveV2 — stop-loss guardian on Reactive Lasna (Omni system contract 0x8888…).
/// @notice Subscribes to GuardedVaultV2.PositionOpened and MockPriceFeed.PriceUpdated on Base Sepolia.
///         When the price falls to/below a position's stop, it requests a callback that makes the
///         vault close the position and refund the owner — no keeper, no user action.
contract AutoGuardReactiveV2 is AbstractReactive {
    uint256 public constant ORIGIN_CHAIN_ID = 84532; // Base Sepolia (origin + destination)
    uint64 public constant CALLBACK_GAS_LIMIT = 1_000_000;

    address public immutable feed;
    address public immutable owner;
    address public vault; // set once after the vault is deployed (vault needs this address first)

    uint256 public immutable openedTopic;
    uint256 public immutable priceTopic;

    struct StopInfo {
        address owner;
        uint256 stopPrice;
        bool active;
    }

    mapping(uint256 => StopInfo) public stops;
    uint256 public positionCount;

    event PositionTracked(uint256 indexed positionId, address indexed owner, uint256 stopPrice);
    event ProtectionTriggered(uint256 indexed positionId, uint256 price, uint256 stopPrice);
    event VaultSet(address vault);

    constructor(address feed_, uint256 openedTopic_, uint256 priceTopic_) payable {
        feed = feed_;
        owner = msg.sender;
        openedTopic = openedTopic_;
        priceTopic = priceTopic_;
        SYSTEM.subscribe(ORIGIN_CHAIN_ID, feed_, priceTopic_, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    /// @notice One-time wiring: the vault is deployed after this contract (it authorizes this
    ///         contract as its callback sender), then registered here and subscribed.
    function setVault(address vault_) external {
        require(msg.sender == owner, "not owner");
        require(vault == address(0), "vault already set");
        vault = vault_;
        SYSTEM.subscribe(ORIGIN_CHAIN_ID, vault_, openedTopic, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        emit VaultSet(vault_);
    }

    /// @notice Settles outstanding debt from this contract's own balance (docs-recommended wrapper).
    function coverDebt() external {
        _coverDebt();
    }

    function react(LogRecord calldata log_) external override onlySystem {
        if (log_.chainId != ORIGIN_CHAIN_ID) return;

        if (log_.topic0 == openedTopic && log_.contractAddress == vault) {
            address posOwner = address(uint160(log_.topic1));
            uint256 positionId = log_.topic2;
            (, uint256 stopPrice) = abi.decode(log_.data, (uint256, uint256));
            stops[positionId] = StopInfo({owner: posOwner, stopPrice: stopPrice, active: true});
            if (positionId > positionCount) positionCount = positionId;
            emit PositionTracked(positionId, posOwner, stopPrice);
            return;
        }

        if (log_.topic0 == priceTopic && log_.contractAddress == feed) {
            uint256 price = abi.decode(log_.data, (uint256));
            uint256 count = positionCount;
            for (uint256 id = 1; id <= count; id++) {
                StopInfo storage s = stops[id];
                if (s.active && price <= s.stopPrice) {
                    s.active = false;
                    emit ProtectionTriggered(id, price, s.stopPrice);
                    bytes memory payload = abi.encodeWithSignature(
                        "executeProtection(address,uint256)",
                        address(0),
                        id
                    );
                    SYSTEM.requestCallbackV_1_0(
                        ISystemContract.CallbackConfiguration_V_1_0({
                            chainId: ORIGIN_CHAIN_ID,
                            recipient: vault,
                            gasLimit: CALLBACK_GAS_LIMIT,
                            payload: payload
                        })
                    );
                }
            }
            return;
        }
    }
}
