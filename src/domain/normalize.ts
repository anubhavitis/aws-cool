import type {
  AwsEksCluster,
  AwsInventory,
  AwsNetworkInterface,
  AwsRouteTable,
  AwsSecurityGroup,
  AwsSubnet,
  AwsTag
} from "./aws-types";
import type {
  TopologyDetailItem,
  TopologyDetailSection,
  TopologyEdge,
  TopologyGraph,
  TopologyNode,
  TopologyWarning
} from "./topology";

const defaultRouteDestinations = new Set(["0.0.0.0/0", "::/0"]);

export function buildTopologyGraph(inventory: AwsInventory): TopologyGraph {
  const nodes = new Map<string, TopologyNode>();
  const edges = new Map<string, TopologyEdge>();
  const warnings: TopologyWarning[] = inventory.warnings.map((warning) => ({
    id: warning.id,
    severity: warning.severity,
    message: warning.message
  }));

  const addNode = (node: TopologyNode) => {
    if (!nodes.has(node.id)) {
      nodes.set(node.id, node);
    }
  };

  const addEdge = (edge: TopologyEdge) => {
    if (edge.source !== edge.target && !edges.has(edge.id)) {
      edges.set(edge.id, edge);
    }
  };

  addNode({
    id: "external:internet",
    type: "external",
    layer: "external",
    label: "Internet",
    description: "Public internet",
    badges: ["external"],
    details: section("Internet", item("Type", "External network"))
  });

  addNode({
    id: "external:on-prem",
    type: "external",
    layer: "external",
    label: "On-prem / VPN",
    description: "External network connected through VPN",
    badges: ["external"],
    details: section("On-prem / VPN", item("Type", "External private network"))
  });

  const routeTableBySubnet = mapRouteTablesToSubnets(inventory.routeTables, inventory.subnets);
  const publicSubnetIds = findPublicSubnetIds(routeTableBySubnet);

  for (const vpc of inventory.vpcs) {
    const id = vpc.VpcId;
    if (!id) continue;
    addNode({
      id,
      type: "vpc",
      layer: "network",
      label: nameFor(vpc.Tags, id),
      description: vpc.CidrBlock,
      status: vpc.State,
      badges: [vpc.IsDefault ? "default" : "vpc"].filter(Boolean),
      details: section(
        "VPC",
        item("ID", id),
        item("CIDR", vpc.CidrBlock),
        item("State", vpc.State),
        item("Default", String(Boolean(vpc.IsDefault)))
      )
    });
  }

  for (const subnet of inventory.subnets) {
    const id = subnet.SubnetId;
    const vpcId = subnet.VpcId;
    const az = subnet.AvailabilityZone ?? "unknown-az";
    if (!id || !vpcId) continue;

    const azId = azNodeId(vpcId, az);
    const subnetKind = publicSubnetIds.has(id) ? "public" : "private";
    const subnetRoutes = routeTableBySubnet.get(id) ?? [];

    addNode({
      id: azId,
      type: "availability-zone",
      layer: "network",
      label: az,
      parentId: vpcId,
      badges: ["az"],
      details: section("Availability zone", item("Zone", az), item("VPC", vpcId))
    });

    addEdge({
      id: `contains:${vpcId}:${azId}`,
      source: vpcId,
      target: azId,
      label: "contains",
      kind: "contains",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${az} belongs to ${vpcId}.`
    });

    addNode({
      id,
      type: "subnet",
      layer: "network",
      label: nameFor(subnet.Tags, id),
      description: subnet.CidrBlock,
      parentId: azId,
      badges: [subnetKind, az],
      details: section(
        "Subnet",
        item("ID", id),
        item("CIDR", subnet.CidrBlock),
        item("Availability zone", az),
        item("Classification", subnetKind),
        item("Auto-assign public IP", String(Boolean(subnet.MapPublicIpOnLaunch))),
        item("Route tables", subnetRoutes.map((table) => table.RouteTableId).filter(Boolean).join(", ") || "None")
      )
    });

    addEdge({
      id: `contains:${azId}:${id}`,
      source: azId,
      target: id,
      label: "contains",
      kind: "contains",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${id} is placed in ${az}.`
    });

    if (subnetKind === "private" && !hasDefaultRoute(subnetRoutes)) {
      warnings.push({
        id: `subnet-no-egress:${id}`,
        severity: "warning",
        resourceId: id,
        message: `${nameFor(subnet.Tags, id)} has no default egress route.`
      });
    }
  }

  for (const table of inventory.routeTables) {
    const id = table.RouteTableId;
    const vpcId = table.VpcId;
    if (!id || !vpcId) continue;

    addNode({
      id,
      type: "route-table",
      layer: "network",
      label: nameFor(table.Tags, id),
      parentId: vpcId,
      badges: [table.Associations?.some((association) => association.Main) ? "main" : "route-table"],
      details: section(
        "Route table",
        item("ID", id),
        item("VPC", vpcId),
        item("Routes", summarizeRoutes(table))
      )
    });

    for (const subnetId of subnetIdsForRouteTable(table, inventory.subnets)) {
      addEdge({
        id: `subnet-route-table:${subnetId}:${id}`,
        source: subnetId,
        target: id,
        label: "uses route table",
        kind: "attachment",
        confidence: "observed",
        direction: "source-to-target",
        explanation: `${subnetId} uses route table ${id}.`
      });
    }
  }

  for (const gateway of inventory.internetGateways) {
    const id = gateway.InternetGatewayId;
    if (!id) continue;
    const vpcId = gateway.Attachments?.find((attachment) => attachment.VpcId)?.VpcId;

    addNode({
      id,
      type: "internet-gateway",
      layer: "network",
      label: nameFor(gateway.Tags, id),
      parentId: vpcId,
      badges: ["igw"],
      details: section("Internet gateway", item("ID", id), item("Attached VPC", vpcId))
    });

    addEdge({
      id: `internet:${id}`,
      source: id,
      target: "external:internet",
      label: "public egress",
      kind: "route",
      confidence: "observed",
      direction: "bidirectional",
      explanation: `${id} attaches the VPC to the public internet.`
    });
  }

  for (const gateway of inventory.natGateways) {
    const id = gateway.NatGatewayId;
    if (!id) continue;

    addNode({
      id,
      type: "nat-gateway",
      layer: "network",
      label: nameFor(gateway.Tags, id),
      parentId: gateway.SubnetId,
      status: gateway.State,
      badges: ["nat", gateway.State ?? ""].filter(Boolean),
      details: section(
        "NAT gateway",
        item("ID", id),
        item("State", gateway.State),
        item("Subnet", gateway.SubnetId),
        item("VPC", gateway.VpcId)
      )
    });

    if (gateway.State && gateway.State !== "available") {
      warnings.push({
        id: `nat-state:${id}`,
        severity: "warning",
        resourceId: id,
        message: `${id} is ${gateway.State}.`
      });
    }
  }

  for (const gateway of inventory.vpnGateways) {
    const id = gateway.VpnGatewayId;
    if (!id) continue;
    const vpcId = gateway.VpcAttachments?.find((attachment) => attachment.VpcId)?.VpcId;

    addNode({
      id,
      type: "vpn-gateway",
      layer: "network",
      label: nameFor(gateway.Tags, id),
      parentId: vpcId,
      status: gateway.State,
      badges: ["vpn", gateway.State ?? ""].filter(Boolean),
      details: section(
        "VPN gateway",
        item("ID", id),
        item("State", gateway.State),
        item("Type", gateway.Type),
        item("Attached VPC", vpcId)
      )
    });
  }

  for (const gateway of inventory.customerGateways) {
    const id = gateway.CustomerGatewayId;
    if (!id) continue;

    addNode({
      id,
      type: "customer-gateway",
      layer: "external",
      label: nameFor(gateway.Tags, id),
      status: gateway.State,
      badges: ["customer-gateway"],
      details: section(
        "Customer gateway",
        item("ID", id),
        item("IP address", gateway.IpAddress),
        item("State", gateway.State),
        item("Type", gateway.Type)
      )
    });

    addEdge({
      id: `customer-onprem:${id}`,
      source: "external:on-prem",
      target: id,
      label: "represents",
      kind: "attachment",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${id} represents the customer side of the VPN.`
    });
  }

  for (const connection of inventory.vpnConnections) {
    const id = connection.VpnConnectionId;
    if (!id) continue;

    addNode({
      id,
      type: "vpn-connection",
      layer: "network",
      label: nameFor(connection.Tags, id),
      status: connection.State,
      badges: ["vpn-connection", connection.State ?? ""].filter(Boolean),
      details: section(
        "VPN connection",
        item("ID", id),
        item("State", connection.State),
        item("Type", connection.Type),
        item("Routes", connection.Routes?.map((route) => route.DestinationCidrBlock).filter(Boolean).join(", ") || "None")
      )
    });

    if (connection.CustomerGatewayId) {
      addEdge({
        id: `vpn-customer:${connection.CustomerGatewayId}:${id}`,
        source: connection.CustomerGatewayId,
        target: id,
        label: "vpn tunnel",
        kind: "attachment",
        confidence: "observed",
        direction: "bidirectional",
        explanation: `${id} connects to customer gateway ${connection.CustomerGatewayId}.`
      });
    }

    if (connection.VpnGatewayId) {
      addEdge({
        id: `vpn-vgw:${id}:${connection.VpnGatewayId}`,
        source: id,
        target: connection.VpnGatewayId,
        label: "vpn tunnel",
        kind: "attachment",
        confidence: "observed",
        direction: "bidirectional",
        explanation: `${id} connects to virtual private gateway ${connection.VpnGatewayId}.`
      });
    }
  }

  for (const [vpcId, groups] of groupByVpc(inventory.securityGroups)) {
    addNode({
      id: `sg-set:${vpcId}`,
      type: "security-group-set",
      layer: "security",
      label: `Security groups (${groups.length})`,
      parentId: vpcId,
      badges: ["security"],
      details: section(
        "Security groups",
        item("Count", String(groups.length)),
        item("Groups", groups.map((group) => group.GroupName || group.GroupId).filter(Boolean).join(", ") || "None"),
        item("Inbound rule sets", String(groups.reduce((count, group) => count + (group.IpPermissions?.length ?? 0), 0))),
        item("Outbound rule sets", String(groups.reduce((count, group) => count + (group.IpPermissionsEgress?.length ?? 0), 0)))
      )
    });
  }

  for (const [subnetId, interfaces] of groupNetworkInterfacesBySubnet(inventory.networkInterfaces)) {
    const first = interfaces[0];
    addNode({
      id: `eni-set:${subnetId}`,
      type: "network-interface-group",
      layer: "network",
      label: `ENIs (${interfaces.length})`,
      parentId: subnetId,
      badges: ["eni"],
      details: section(
        "Network interfaces",
        item("Subnet", subnetId),
        item("Count", String(interfaces.length)),
        item("Types", summarizeInterfaceTypes(interfaces)),
        item("Example private IP", first?.PrivateIpAddress)
      )
    });
  }

  for (const cluster of inventory.eksClusters) {
    const id = clusterId(cluster);
    const vpcId = cluster.resourcesVpcConfig?.vpcId;

    addNode({
      id,
      type: "eks-cluster",
      layer: "app",
      label: cluster.name ?? id,
      parentId: vpcId,
      status: cluster.status,
      badges: ["eks", cluster.status ?? ""].filter(Boolean),
      details: section(
        "EKS cluster",
        item("Name", cluster.name),
        item("Status", cluster.status),
        item("Version", cluster.version),
        item("VPC", vpcId),
        item("Public endpoint", String(Boolean(cluster.resourcesVpcConfig?.endpointPublicAccess))),
        item("Private endpoint", String(Boolean(cluster.resourcesVpcConfig?.endpointPrivateAccess)))
      )
    });

    for (const subnetId of cluster.resourcesVpcConfig?.subnetIds ?? []) {
      addEdge({
        id: `eks-subnet:${id}:${subnetId}`,
        source: id,
        target: subnetId,
        label: "cluster subnet",
        kind: "app",
        confidence: "observed",
        direction: "source-to-target",
        explanation: `${cluster.name ?? id} is configured to use subnet ${subnetId}.`
      });
    }
  }

  for (const nodeGroup of inventory.eksNodeGroups) {
    const id = `eks-nodegroup:${nodeGroup.clusterName}:${nodeGroup.nodegroupName}`;
    const clusterNodeId = `eks:${nodeGroup.clusterName}`;

    addNode({
      id,
      type: "eks-nodegroup",
      layer: "app",
      label: nodeGroup.nodegroupName ?? "Node group",
      parentId: clusterNodeId,
      status: nodeGroup.status,
      badges: ["nodegroup", nodeGroup.status ?? ""].filter(Boolean),
      details: section(
        "EKS node group",
        item("Cluster", nodeGroup.clusterName),
        item("Name", nodeGroup.nodegroupName),
        item("Status", nodeGroup.status),
        item("Version", nodeGroup.version),
        item("Instance types", nodeGroup.instanceTypes?.join(", ")),
        item("Desired size", numberValue(nodeGroup.scalingConfig?.desiredSize)),
        item("Subnets", nodeGroup.subnets?.join(", "))
      )
    });

    addEdge({
      id: `eks-nodegroup-cluster:${clusterNodeId}:${id}`,
      source: clusterNodeId,
      target: id,
      label: "owns",
      kind: "app",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${nodeGroup.nodegroupName ?? id} belongs to ${nodeGroup.clusterName}.`
    });

    for (const subnetId of nodeGroup.subnets ?? []) {
      addEdge({
        id: `eks-nodegroup-subnet:${id}:${subnetId}`,
        source: id,
        target: subnetId,
        label: "runs in",
        kind: "app",
        confidence: "observed",
        direction: "source-to-target",
        explanation: `${nodeGroup.nodegroupName ?? id} can place worker nodes in ${subnetId}.`
      });
    }
  }

  for (const kubernetesNode of inventory.kubernetesNodes ?? []) {
    const clusterNodeId = `eks:${kubernetesNode.clusterName}`;
    const id = kubernetesNodeId(kubernetesNode.clusterName, kubernetesNode.name);

    addNode({
      id,
      type: "k8s-node",
      layer: "app",
      label: kubernetesNode.name,
      parentId: clusterNodeId,
      status: kubernetesNode.ready ? "Ready" : "Not ready",
      badges: ["node", kubernetesNode.nodeGroup ?? ""].filter(Boolean),
      details: section(
        "Kubernetes node",
        item("Cluster", kubernetesNode.clusterName),
        item("Node", kubernetesNode.name),
        item("Ready", String(kubernetesNode.ready)),
        item("Node group", kubernetesNode.nodeGroup),
        item("Instance", kubernetesNode.instanceId),
        item("Instance type", kubernetesNode.instanceType),
        item("Zone", kubernetesNode.zone),
        item("Pods", String(kubernetesNode.podCount))
      )
    });

    addEdge({
      id: `k8s-cluster-node:${clusterNodeId}:${id}`,
      source: clusterNodeId,
      target: id,
      label: "has node",
      kind: "app",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${kubernetesNode.name} is registered to ${kubernetesNode.clusterName}.`
    });

    if (kubernetesNode.nodeGroup) {
      const nodeGroupId = `eks-nodegroup:${kubernetesNode.clusterName}:${kubernetesNode.nodeGroup}`;
      addEdge({
        id: `k8s-nodegroup-node:${nodeGroupId}:${id}`,
        source: nodeGroupId,
        target: id,
        label: "contains node",
        kind: "app",
        confidence: "observed",
        direction: "source-to-target",
        explanation: `${kubernetesNode.name} belongs to node group ${kubernetesNode.nodeGroup}.`
      });
    }
  }

  for (const workload of inventory.kubernetesWorkloads ?? []) {
    const clusterNodeId = `eks:${workload.clusterName}`;
    const id = kubernetesWorkloadId(workload.clusterName, workload.namespace, workload.kind, workload.name);

    addNode({
      id,
      type: "k8s-workload",
      layer: "app",
      label: workload.name,
      description: `${workload.namespace} / ${workload.kind}`,
      parentId: clusterNodeId,
      badges: [workload.kind.toLowerCase(), workload.namespace],
      details: section(
        "Kubernetes workload",
        item("Cluster", workload.clusterName),
        item("Namespace", workload.namespace),
        item("Kind", workload.kind),
        item("Name", workload.name),
        item("Ready", readinessSummary(workload.readyReplicas, workload.desiredReplicas)),
        item("Pods", String(workload.podCount)),
        item("Nodes", workload.nodeNames.join(", ") || "Not scheduled"),
        item("Images", workload.images.join(", ") || "Unknown")
      )
    });

    addEdge({
      id: `k8s-cluster-workload:${clusterNodeId}:${id}`,
      source: clusterNodeId,
      target: id,
      label: "runs workload",
      kind: "app",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${workload.name} runs inside ${workload.clusterName}.`
    });

    for (const nodeName of workload.nodeNames) {
      const nodeId = kubernetesNodeId(workload.clusterName, nodeName);
      if (!nodes.has(nodeId)) continue;
      addEdge({
        id: `k8s-workload-node:${id}:${nodeId}`,
        source: id,
        target: nodeId,
        label: "scheduled on",
        kind: "app",
        confidence: "observed",
        direction: "source-to-target",
        explanation: `${workload.name} has pods scheduled on ${nodeName}.`
      });
    }
  }

  for (const [subnetId, routeTables] of routeTableBySubnet) {
    for (const table of routeTables) {
      for (const route of table.Routes ?? []) {
        if (!isDefaultRoute(route)) continue;
        if (route.GatewayId?.startsWith("igw-")) {
          addEdge({
            id: `route-igw:${subnetId}:${route.GatewayId}`,
            source: subnetId,
            target: route.GatewayId,
            label: "default route",
            kind: "route",
            confidence: "inferred",
            direction: "source-to-target",
            explanation: `${subnetId} sends default internet traffic to ${route.GatewayId}.`
          });
        }
        if (route.NatGatewayId) {
          addEdge({
            id: `route-nat:${subnetId}:${route.NatGatewayId}`,
            source: subnetId,
            target: route.NatGatewayId,
            label: "default egress",
            kind: "route",
            confidence: "inferred",
            direction: "source-to-target",
            explanation: `${subnetId} sends default outbound traffic through NAT gateway ${route.NatGatewayId}.`
          });
        }
        if (route.GatewayId?.startsWith("vgw-")) {
          addEdge({
            id: `route-vgw:${subnetId}:${route.GatewayId}`,
            source: subnetId,
            target: route.GatewayId,
            label: "private route",
            kind: "route",
            confidence: "inferred",
            direction: "bidirectional",
            explanation: `${subnetId} has a default route to VPN gateway ${route.GatewayId}.`
          });
        }
      }
    }
  }

  return {
    profile: inventory.profile,
    region: inventory.region,
    fetchedAt: inventory.fetchedAt,
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    warnings
  };
}

function mapRouteTablesToSubnets(routeTables: AwsRouteTable[], subnets: AwsSubnet[]) {
  const explicit = new Map<string, AwsRouteTable[]>();
  const mainByVpc = new Map<string, AwsRouteTable[]>();

  for (const table of routeTables) {
    for (const association of table.Associations ?? []) {
      if (association.SubnetId) {
        const current = explicit.get(association.SubnetId) ?? [];
        current.push(table);
        explicit.set(association.SubnetId, current);
      }
      if (association.Main && table.VpcId) {
        const current = mainByVpc.get(table.VpcId) ?? [];
        current.push(table);
        mainByVpc.set(table.VpcId, current);
      }
    }
  }

  const mapped = new Map<string, AwsRouteTable[]>();
  for (const subnet of subnets) {
    if (!subnet.SubnetId) continue;
    mapped.set(subnet.SubnetId, explicit.get(subnet.SubnetId) ?? mainByVpc.get(subnet.VpcId ?? "") ?? []);
  }

  return mapped;
}

function findPublicSubnetIds(routeTableBySubnet: Map<string, AwsRouteTable[]>) {
  const publicSubnetIds = new Set<string>();
  for (const [subnetId, routeTables] of routeTableBySubnet) {
    if (routeTables.some((table) => table.Routes?.some((route) => isDefaultRoute(route) && route.GatewayId?.startsWith("igw-")))) {
      publicSubnetIds.add(subnetId);
    }
  }
  return publicSubnetIds;
}

function subnetIdsForRouteTable(routeTable: AwsRouteTable, subnets: AwsSubnet[]) {
  const explicit = routeTable.Associations?.map((association) => association.SubnetId).filter(Boolean) ?? [];
  if (explicit.length > 0) return explicit as string[];
  const isMain = routeTable.Associations?.some((association) => association.Main);
  if (!isMain) return [];
  return subnets.filter((subnet) => subnet.VpcId === routeTable.VpcId).map((subnet) => subnet.SubnetId).filter(Boolean) as string[];
}

function isDefaultRoute(route: { DestinationCidrBlock?: string; DestinationIpv6CidrBlock?: string }) {
  return defaultRouteDestinations.has(route.DestinationCidrBlock ?? "") || defaultRouteDestinations.has(route.DestinationIpv6CidrBlock ?? "");
}

function hasDefaultRoute(routeTables: AwsRouteTable[]) {
  return routeTables.some((table) => table.Routes?.some(isDefaultRoute));
}

function summarizeRoutes(routeTable: AwsRouteTable) {
  const routes = routeTable.Routes ?? [];
  if (routes.length === 0) return "None";
  return routes
    .map((route) => {
      const target = route.GatewayId ?? route.NatGatewayId ?? route.TransitGatewayId ?? route.VpcPeeringConnectionId ?? route.NetworkInterfaceId ?? "local";
      return `${route.DestinationCidrBlock ?? route.DestinationIpv6CidrBlock ?? "unknown"} -> ${target}`;
    })
    .join("; ");
}

function groupByVpc(groups: AwsSecurityGroup[]) {
  const grouped = new Map<string, AwsSecurityGroup[]>();
  for (const group of groups) {
    if (!group.VpcId) continue;
    const current = grouped.get(group.VpcId) ?? [];
    current.push(group);
    grouped.set(group.VpcId, current);
  }
  return grouped;
}

function groupNetworkInterfacesBySubnet(interfaces: AwsNetworkInterface[]) {
  const grouped = new Map<string, AwsNetworkInterface[]>();
  for (const networkInterface of interfaces) {
    if (!networkInterface.SubnetId) continue;
    const current = grouped.get(networkInterface.SubnetId) ?? [];
    current.push(networkInterface);
    grouped.set(networkInterface.SubnetId, current);
  }
  return grouped;
}

function summarizeInterfaceTypes(interfaces: AwsNetworkInterface[]) {
  const counts = new Map<string, number>();
  for (const networkInterface of interfaces) {
    const type = networkInterface.InterfaceType ?? "unknown";
    counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts.entries()].map(([type, count]) => `${type}: ${count}`).join(", ");
}

function clusterId(cluster: AwsEksCluster) {
  return `eks:${cluster.name ?? cluster.arn ?? "unknown"}`;
}

function kubernetesNodeId(clusterName: string, nodeName: string) {
  return `k8s-node:${clusterName}:${nodeName}`;
}

function kubernetesWorkloadId(clusterName: string, namespace: string, kind: string, name: string) {
  return `k8s-workload:${clusterName}:${namespace}:${kind}:${name}`;
}

function readinessSummary(ready: number | undefined, desired: number | undefined) {
  if (ready === undefined && desired === undefined) return "Unknown";
  return `${ready ?? "?"}/${desired ?? "?"}`;
}

function azNodeId(vpcId: string, az: string) {
  return `az:${vpcId}:${az}`;
}

function nameFor(tags: AwsTag[] | undefined, fallback: string) {
  return tags?.find((tag) => tag.Key === "Name")?.Value || fallback;
}

function section(title: string, ...items: TopologyDetailItem[]): TopologyDetailSection[] {
  return [{ title, items: items.filter((detail) => detail.value !== "") }];
}

function item(label: string, value: unknown): TopologyDetailItem {
  return {
    label,
    value: value === undefined || value === null || value === "" ? "Unknown" : String(value)
  };
}

function numberValue(value: number | undefined) {
  return value === undefined ? undefined : String(value);
}
