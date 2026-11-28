
# Aureus Quant Terminal

### Agentic AI-Powered Quantitative Trading Platform

![React](https://img.shields.io/badge/React-Frontend-61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-Language-3178C6)
![Node.js](https://img.shields.io/badge/Node.js-Backend-339933)
![Gemini](https://img.shields.io/badge/Gemini-Generative_AI-4285F4)
![SQLite](https://img.shields.io/badge/SQLite-Database-003B57)
![Docker](https://img.shields.io/badge/Docker-Deployment-2496ED)

## Project Overview

Aureus Quant Terminal is an AI-powered quantitative trading and research platform designed to combine generative AI, agentic workflows, algorithmic strategy development, reinforcement learning simulation, market analysis, and risk management within a unified workspace.

The project explores practical applications of artificial intelligence and full-stack software engineering in financial technology.

## Core Features

### Artificial Intelligence
- Agentic AI swarm workflows
- Large Language Model integration
- AI-powered strategy synthesis
- Quantitative AI chatbot
- Autonomous market research
- News sentiment analysis
- AI model ensemble analysis

### Reinforcement Learning
- RL model simulation
- Agent training arena
- Policy backtesting
- Model performance evaluation
- Reward and performance telemetry

### Strategy Development
- Strategy Code Lab
- Custom trading strategy development
- Technical indicator condition builder
- Genetic strategy optimization
- Walk-forward analysis
- Historical backtesting

### Market Intelligence
- Indian futures and options analysis
- Real-time market data integration
- Option chain analysis
- Order flow monitoring
- Option Greeks calculations
- Market sentiment analysis
- WebSocket-based market data streaming

### Broker Integration and Risk Management
- Flattrade broker integration
- Paper trading adapter
- Broker credential vault
- Circuit breaker mechanisms
- Daily profit protection
- Risk management engine
- Trade journal and session auditing

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript, Vite |
| Backend | Node.js, TypeScript |
| Artificial Intelligence | Google Gemini API |
| AI Workflows | Agentic AI, LLM integration |
| Machine Learning | Reinforcement learning simulation |
| Database | SQLite |
| Authentication | Firebase |
| Market Connectivity | REST APIs, WebSockets |
| Broker Integration | Flattrade |
| Deployment | Docker, Docker Compose |
| Version Control | Git, GitHub |

## System Architecture

```mermaid
flowchart TD
    A[React Trading Dashboard] --> B[Backend API]
    B --> C[Gemini AI Services]
    C --> D[Agentic AI Workflows]
    C --> E[Strategy Synthesizer]
    B --> F[Market Data Engine]
    F --> G[Flattrade API]
    F --> H[WebSocket Streams]
    B --> I[SQLite Database]
    A --> J[RL Simulation]
    A --> K[Backtesting Engine]
    A --> L[Risk Management]
```

## Project Screenshots

### Trading Workspace

![Trading Workspace](./workspace_home.png)

### Active Workspace

![Active Workspace](./workspace_active.png)

### Order Flow and Market Intelligence

![Order Flow](./order_flow_blast_tab.png)

## Project Structure

```text
aureus-agentic-trading/
├── src/
│   ├── components/
│   ├── data/
│   ├── server/
│   ├── services/
│   ├── types/
│   └── utils/
├── public/
├── server.ts
├── Dockerfile
├── docker-compose.yml
├── package.json
├── .env.example
├── .gitignore
└── README.md
```

## Local Installation

### Prerequisites

- Node.js
- npm
- Git
- Google Gemini API key for AI features
- Docker (optional)

### Clone the repository

```bash
git clone https://github.com/hiteshrmali2211-byte/aureus-agentic-trading.git
cd aureus-agentic-trading
```

### Install dependencies

```bash
npm ci
```

### Configure environment variables

```bash
cp .env.example .env
```

Configure the required environment variables locally. Never commit real API keys or broker credentials.

### Start the application

```bash
npm run dev
```

### Production build

```bash
npm run build
npm start
```

### Docker deployment

```bash
docker compose up --build -d
```

## Security

The project includes mechanisms for:

- Environment-based credential configuration
- Broker credential encryption
- Authentication and session management
- Email verification
- Local database persistence
- Trading risk controls

Sensitive credentials and local databases are excluded from version control.

## Testing

The source code includes test files covering:

- Authentication
- Broker connectivity
- WebSocket market data
- Risk management
- Reinforcement learning simulation
- Strategy calculations
- Option Greeks
- Genetic optimization
- Walk-forward analysis
- Session management
- Trade journal calculations

## Current Project Status

Actively under development.

AI-generated strategies, reinforcement learning simulations, market connectivity, and execution-related features require continued validation and testing.

The project is intended for research, education, paper trading, and software engineering demonstration.

## Disclaimer

This software does not constitute financial advice. Simulated performance does not guarantee future returns. Live trading involves financial risk.

## Developer

**Hitesh Rameshkumar Mali**

B.Tech — Computer Science and Engineering

Areas of Interest:
- Artificial Intelligence
- Generative AI
- Agentic AI
- Full-Stack Engineering
- Reinforcement Learning
- Financial Technology
- Cloud Computing

GitHub: https://github.com/hiteshrmali2211-byte

## Quality Assurance & Verification

| Verification | Result |
|---|---|
| Automated Tests | 205/205 Passed |
| Test Pass Rate | 100% |
| Test Suites | 6 |
| TypeScript Validation | Passed |
| Production Build | Passed |
| Fresh Clone Installation | Passed |
| npm Audit | 0 reported vulnerabilities |
| Source Credential Scan | 0 detected secrets |

### Run Automated Tests

Run all test suites sequentially to avoid SQLite test contention:

    npm test

### Known Limitations

- Parallel database test execution requires improved isolation.
- Live AI and broker services require valid external credentials.
- Reinforcement learning simulations and paper trading results do not guarantee live trading performance.

