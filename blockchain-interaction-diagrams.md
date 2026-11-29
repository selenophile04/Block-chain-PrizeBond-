# Blockchain Interaction Testing Diagrams

## Blockchain Interaction Testing Flow

```mermaid
flowchart LR
  A[Frontend HTML/JS] --> B[contract-config.js and ABI JSON]
  B --> C[ethers.js Contract Instance]
  C --> D[Hardhat JSON-RPC Provider]
  D --> E[Smart Contracts]
  E --> F[State, Events, Revert Errors]
  F --> A
```

## Blockchain Interaction Test Coverage

```mermaid
flowchart TD
  T[Blockchain Interaction Test Suite] --> A[ABI and Address Validation]
  T --> B[Read Calls]
  T --> C[Write Transactions]
  T --> D[Invalid Request Handling]
  T --> E[End-to-End Contract Workflow]
  A --> P[PASS]
  B --> P
  C --> P
  D --> P
  E --> P
```
