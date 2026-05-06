export type ResourceType =
  | "external"
  | "vpc"
  | "availability-zone"
  | "subnet"
  | "route-table"
  | "internet-gateway"
  | "nat-gateway"
  | "vpn-gateway"
  | "customer-gateway"
  | "vpn-connection"
  | "eks-cluster"
  | "eks-nodegroup"
  | "k8s-namespace"
  | "k8s-node"
  | "k8s-workload"
  | "network-interface-group"
  | "security-group-set";

export type ResourceLayer = "external" | "network" | "app" | "security";

export type TopologyDetailItem = {
  label: string;
  value: string;
};

export type TopologyDetailSection = {
  title: string;
  items: TopologyDetailItem[];
};

export type TopologyPosition = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type TopologyNode = {
  id: string;
  type: ResourceType;
  layer: ResourceLayer;
  label: string;
  description?: string;
  parentId?: string;
  status?: string;
  badges: string[];
  details: TopologyDetailSection[];
  position?: TopologyPosition;
};

export type TopologyEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: "contains" | "attachment" | "route" | "app" | "security";
  confidence: "observed" | "inferred" | "possible";
  direction: "source-to-target" | "target-to-source" | "bidirectional";
  explanation: string;
};

export type TopologyWarning = {
  id: string;
  severity: "info" | "warning" | "error";
  message: string;
  resourceId?: string;
};

export type TopologyGraph = {
  profile: string;
  region: string;
  fetchedAt: string;
  nodes: TopologyNode[];
  edges: TopologyEdge[];
  warnings: TopologyWarning[];
};
