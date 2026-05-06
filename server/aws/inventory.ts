import {
  DescribeCustomerGatewaysCommand,
  DescribeInternetGatewaysCommand,
  DescribeNatGatewaysCommand,
  DescribeNetworkInterfacesCommand,
  DescribeRouteTablesCommand,
  DescribeSecurityGroupsCommand,
  DescribeSubnetsCommand,
  DescribeVpcsCommand,
  DescribeVpnConnectionsCommand,
  DescribeVpnGatewaysCommand,
  EC2Client
} from "@aws-sdk/client-ec2";
import {
  DescribeClusterCommand,
  DescribeNodegroupCommand,
  EKSClient,
  ListClustersCommand,
  ListNodegroupsCommand
} from "@aws-sdk/client-eks";
import { fromIni } from "@aws-sdk/credential-providers";
import type { AwsEksCluster, AwsEksNodeGroup, AwsInventory, AwsInventoryWarning } from "../../src/domain/aws-types";
import { fetchKubernetesInventory } from "./kubernetes";

export type FetchInventoryInput = {
  profile: string;
  region: string;
};

export async function fetchAwsInventory(input: FetchInventoryInput): Promise<AwsInventory> {
  const credentials = fromIni({ profile: input.profile });
  const ec2 = new EC2Client({ region: input.region, credentials });
  const eks = new EKSClient({ region: input.region, credentials });
  const warnings: AwsInventoryWarning[] = [];

  const [
    vpcs,
    subnets,
    routeTables,
    internetGateways,
    natGateways,
    vpnGateways,
    customerGateways,
    vpnConnections,
    securityGroups,
    networkInterfaces,
    eksClusters
  ] = await Promise.all([
    safeFetch("VPCs", warnings, [], async () => (await ec2.send(new DescribeVpcsCommand({}))).Vpcs ?? []),
    safeFetch("subnets", warnings, [], async () => (await ec2.send(new DescribeSubnetsCommand({}))).Subnets ?? []),
    safeFetch("route tables", warnings, [], async () => (await ec2.send(new DescribeRouteTablesCommand({}))).RouteTables ?? []),
    safeFetch("internet gateways", warnings, [], async () => (await ec2.send(new DescribeInternetGatewaysCommand({}))).InternetGateways ?? []),
    safeFetch("NAT gateways", warnings, [], async () => (await ec2.send(new DescribeNatGatewaysCommand({}))).NatGateways ?? []),
    safeFetch("VPN gateways", warnings, [], async () => (await ec2.send(new DescribeVpnGatewaysCommand({}))).VpnGateways ?? []),
    safeFetch("customer gateways", warnings, [], async () => (await ec2.send(new DescribeCustomerGatewaysCommand({}))).CustomerGateways ?? []),
    safeFetch("VPN connections", warnings, [], async () => (await ec2.send(new DescribeVpnConnectionsCommand({}))).VpnConnections ?? []),
    safeFetch("security groups", warnings, [], async () => (await ec2.send(new DescribeSecurityGroupsCommand({}))).SecurityGroups ?? []),
    safeFetch("network interfaces", warnings, [], async () => (await ec2.send(new DescribeNetworkInterfacesCommand({}))).NetworkInterfaces ?? []),
    fetchEksClusters(eks, warnings)
  ]);

  const eksNodeGroups = await fetchEksNodeGroups(eks, eksClusters, warnings);
  const { kubernetesNodes, kubernetesWorkloads } = await fetchKubernetesInventory(eksClusters, warnings, input);

  return {
    profile: input.profile,
    region: input.region,
    fetchedAt: new Date().toISOString(),
    warnings,
    vpcs,
    subnets,
    routeTables,
    internetGateways,
    natGateways,
    vpnGateways,
    customerGateways,
    vpnConnections,
    securityGroups,
    networkInterfaces,
    eksClusters,
    eksNodeGroups,
    kubernetesNodes,
    kubernetesWorkloads
  } as AwsInventory;
}

async function fetchEksClusters(eks: EKSClient, warnings: AwsInventoryWarning[]) {
  const names = await safeFetch("EKS clusters", warnings, [], async () => (await eks.send(new ListClustersCommand({}))).clusters ?? []);
  const clusters = await Promise.all(
    names.map((name) =>
      safeFetch(`EKS cluster ${name}`, warnings, undefined, async () => (await eks.send(new DescribeClusterCommand({ name }))).cluster)
    )
  );
  return clusters.filter(Boolean) as AwsEksCluster[];
}

async function fetchEksNodeGroups(eks: EKSClient, clusters: AwsEksCluster[], warnings: AwsInventoryWarning[]) {
  const nested = await Promise.all(
    clusters.map(async (cluster) => {
      if (!cluster.name) return [];
      const names = await safeFetch(
        `EKS node groups for ${cluster.name}`,
        warnings,
        [],
        async () => (await eks.send(new ListNodegroupsCommand({ clusterName: cluster.name }))).nodegroups ?? []
      );

      const nodeGroups = await Promise.all(
        names.map((nodegroupName) =>
          safeFetch(`EKS node group ${cluster.name}/${nodegroupName}`, warnings, undefined, async () => {
            const output = await eks.send(new DescribeNodegroupCommand({ clusterName: cluster.name, nodegroupName }));
            return output.nodegroup ? { ...output.nodegroup, clusterName: cluster.name } : undefined;
          })
        )
      );

      return nodeGroups.filter(Boolean) as AwsEksNodeGroup[];
    })
  );

  return nested.flat();
}

async function safeFetch<T>(label: string, warnings: AwsInventoryWarning[], fallback: T, fetcher: () => Promise<T>): Promise<T> {
  try {
    return await fetcher();
  } catch (error) {
    warnings.push({
      id: `fetch:${label.toLowerCase().replaceAll(" ", "-")}`,
      severity: "warning",
      message: `Could not fetch ${label}.`,
      detail: error instanceof Error ? error.message : String(error)
    });
    return fallback;
  }
}
