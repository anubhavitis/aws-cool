import {
  Box,
  Boxes,
  CircleDashed,
  Cloud,
  HardDrive,
  Layers,
  Network,
  Route,
  Router,
  Server,
  Shield,
  Workflow
} from "lucide-react";
import type { CSSProperties } from "react";
import type { ResourceType } from "../domain/topology";

type ResourceVisual = {
  label: string;
  color: string;
  rgb: string;
  Icon: typeof Box;
};

export const resourceVisuals: Record<ResourceType, ResourceVisual> = {
  external: {
    label: "External",
    color: "#d98f45",
    rgb: "217, 143, 69",
    Icon: Cloud
  },
  vpc: {
    label: "VPC",
    color: "#6f8cff",
    rgb: "111, 140, 255",
    Icon: Layers
  },
  "availability-zone": {
    label: "Availability zone",
    color: "#9aa9b2",
    rgb: "154, 169, 178",
    Icon: CircleDashed
  },
  subnet: {
    label: "Subnet",
    color: "#58c7d6",
    rgb: "88, 199, 214",
    Icon: Network
  },
  "route-table": {
    label: "Route table",
    color: "#f0a15d",
    rgb: "240, 161, 93",
    Icon: Route
  },
  "internet-gateway": {
    label: "Internet gateway",
    color: "#37cfa3",
    rgb: "55, 207, 163",
    Icon: Router
  },
  "nat-gateway": {
    label: "NAT gateway",
    color: "#4bc978",
    rgb: "75, 201, 120",
    Icon: Router
  },
  "vpn-gateway": {
    label: "VPN gateway",
    color: "#c58cff",
    rgb: "197, 140, 255",
    Icon: Router
  },
  "customer-gateway": {
    label: "Customer gateway",
    color: "#d0905f",
    rgb: "208, 144, 95",
    Icon: Box
  },
  "vpn-connection": {
    label: "VPN connection",
    color: "#d3b257",
    rgb: "211, 178, 87",
    Icon: Route
  },
  "eks-cluster": {
    label: "EKS cluster",
    color: "#a893ff",
    rgb: "168, 147, 255",
    Icon: Workflow
  },
  "eks-nodegroup": {
    label: "EKS node group",
    color: "#8e76e8",
    rgb: "142, 118, 232",
    Icon: Workflow
  },
  "k8s-namespace": {
    label: "Kubernetes namespace",
    color: "#53c982",
    rgb: "83, 201, 130",
    Icon: Layers
  },
  "k8s-node": {
    label: "Kubernetes node",
    color: "#73c7d8",
    rgb: "115, 199, 216",
    Icon: Server
  },
  "k8s-workload": {
    label: "Kubernetes workload",
    color: "#40b65a",
    rgb: "64, 182, 90",
    Icon: Boxes
  },
  "network-interface-group": {
    label: "Network interfaces",
    color: "#86a0ad",
    rgb: "134, 160, 173",
    Icon: HardDrive
  },
  "security-group-set": {
    label: "Security group",
    color: "#f06778",
    rgb: "240, 103, 120",
    Icon: Shield
  }
};

export function getResourceVisual(type: ResourceType) {
  return resourceVisuals[type];
}

export function resourceVisualStyle(type: ResourceType): CSSProperties {
  const visual = getResourceVisual(type);
  return {
    "--resource-color": visual.color,
    "--resource-rgb": visual.rgb
  } as CSSProperties;
}
