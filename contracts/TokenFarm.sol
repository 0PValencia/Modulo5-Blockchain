// SPDX-License-Identifier: MIT
pragma solidity ^0.8.18;

import "./DAppToken.sol";
import "./LPToken.sol";

contract TokenFarm {
    string public name = "Proportional Token Farm";
    address public owner;
    DAppToken public dappToken;
    LPToken public lpToken;
    uint256 public constant REWARD_PER_BLOCK = 1e18;
    uint256 public totalStakingBalance;
    address[] public stakers;

    mapping(address => uint256) public stakingBalance;
    mapping(address => uint256) public checkpoints;
    mapping(address => uint256) public pendingRewards;
    mapping(address => bool)    public hasStaked;
    mapping(address => bool)    public isStaking;

    // Eventos
    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event RewardsClaimed(address indexed user, uint256 amount);
    event RewardsDistributed(address indexed user, uint256 amount);

    constructor(DAppToken _dappToken, LPToken _lpToken) {
        owner      = msg.sender;
        dappToken  = _dappToken;
        lpToken    = _lpToken;
    }

    modifier onlyOwner() {
        require(msg.sender == owner, "No eres el owner");
        _;
    }

    modifier onlyStaker() {
        require(isStaking[msg.sender], "No tienes stake activo");
        _;
    }

    function deposit(uint256 _amount) external {
        require(_amount > 0, "Amount > 0");
        // recalcula recompensas
        distributeRewards(msg.sender);

        lpToken.transferFrom(msg.sender, address(this), _amount);

        stakingBalance[msg.sender]      += _amount;
        totalStakingBalance            += _amount;

        if (!hasStaked[msg.sender]) {
            stakers.push(msg.sender);
            hasStaked[msg.sender] = true;
        }
        isStaking[msg.sender] = true;

        // si es su primer depósito, fija el checkpoint
        if (checkpoints[msg.sender] == 0) {
            checkpoints[msg.sender] = block.number;
        }

        emit Deposited(msg.sender, _amount);
    }

    function withdraw() external onlyStaker {
        uint256 balance = stakingBalance[msg.sender];
        require(balance > 0, "No stake");

        distributeRewards(msg.sender);

        stakingBalance[msg.sender] = 0;
        totalStakingBalance       -= balance;
        isStaking[msg.sender]      = false;

        lpToken.transfer(msg.sender, balance);
        emit Withdrawn(msg.sender, balance);
    }

    function claimRewards() external {
        uint256 amount = pendingRewards[msg.sender];
        require(amount > 0, "No rewards");

        pendingRewards[msg.sender] = 0;
        dappToken.mint(msg.sender, amount);
        emit RewardsClaimed(msg.sender, amount);
    }

    function distributeRewardsAll() external onlyOwner {
        for (uint i = 0; i < stakers.length; i++) {
            address user = stakers[i];
            if (isStaking[user]) {
                distributeRewards(user);
                emit RewardsDistributed(user, pendingRewards[user]);
            }
        }
    }

    function distributeRewards(address beneficiary) private {
        uint256 lastCp = checkpoints[beneficiary];
        if (block.number <= lastCp || totalStakingBalance == 0) {
            checkpoints[beneficiary] = block.number;
            return;
        }

        uint256 blocksPassed = block.number - lastCp;
        // participación * PREC / total
        uint256 share  = (stakingBalance[beneficiary] * 1e18) / totalStakingBalance;
        uint256 reward = (REWARD_PER_BLOCK * blocksPassed * share) / 1e18;
        pendingRewards[beneficiary] += reward;
        checkpoints[beneficiary]   = block.number;
    }
}
