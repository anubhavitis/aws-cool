# aws-cool

`aws-cool` is a local-first AWS topology visualizer for people who need to understand cloud networking without reading raw AWS configuration dumps.

The app uses your existing AWS CLI profiles, fetches live AWS data, and renders a dark, minimal architecture canvas with VPCs, external networks, EKS clusters, and directional network/app paths.

## Current Scope

- Single AWS account/profile at a time, with UI structure ready for multiple profiles.
- Region selector, defaulting to Ireland (`eu-west-1`).
- VPC selector so one VPC is visualized at a time.
- Live refresh from AWS using local CLI credentials.
- Overview mode that keeps the canvas quiet by default.
- Optional visibility toggles for subnets, gateways, route tables, compute details, security groups, and line types.
- Left-to-right topology flow: external networks, VPC/network, then app/EKS.
- Clickable resources and paths with simplified details.

## Tech Stack

- Bun
- Vite
- React
- Express local API
- AWS SDK for JavaScript
- React Flow for pan/zoom canvas behavior
- ELK for automatic graph layout
- Vitest and Testing Library

## Requirements

- Bun `1.2.x`
- AWS CLI configured locally
- At least one AWS profile that can read EC2 and EKS metadata

The app does not ask for AWS keys in the browser. The local API uses the same profile credentials your AWS CLI already uses.

## Setup

```bash
bun install
```

## Run Locally

```bash
bun run dev
```

Then open:

```text
http://127.0.0.1:5173
```

The dev command starts:

- Vite web app on `127.0.0.1:5173`
- Express API on `localhost:4173`

## Verify

```bash
bun run test
bun run build
```

There is currently no `lint` script.

## How It Works

The browser talks only to the local Express API. The API reads AWS using the selected profile and region, normalizes AWS resources into a topology graph, and sends that simplified graph to the UI.

The UI then:

- filters the graph to the selected VPC,
- applies visibility toggles,
- promotes hidden subnet/gateway routes into overview-level summary paths,
- lays nodes out left-to-right,
- renders resource cards and animated directional links.

## AWS Data Currently Used

- VPCs
- Subnets
- Availability zones
- Internet gateways
- NAT gateways
- VPN gateways
- Customer gateways
- VPN connections
- Route tables
- Network interfaces
- Security groups
- EKS clusters
- EKS node groups
- Kubernetes workloads through EKS API access, with `kubectl` context fallback
- Kubernetes nodes through EKS API access, with `kubectl` context fallback

## Notes

- Raw AWS config is intentionally not shown in the UI yet.
- The canvas is optimized for understanding the architecture first, then drilling into details.
- The current implementation is local-first, but the frontend/API split keeps a future hosted version realistic.
