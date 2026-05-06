import { describe, expect, it } from "vitest";
import type { AwsInventory } from "../src/domain/aws-types";
import { buildTopologyGraph } from "../src/domain/normalize";

describe("buildTopologyGraph", () => {
  it("classifies public and private subnets and links EKS to its network", () => {
    const graph = buildTopologyGraph(sampleInventory());

    expect(graph.nodes.find((node) => node.id === "subnet-public")?.badges).toContain("public");
    expect(graph.nodes.find((node) => node.id === "subnet-private")?.badges).toContain("private");
    expect(graph.nodes.find((node) => node.id === "eks:platform")).toMatchObject({
      type: "eks-cluster",
      label: "platform"
    });
    expect(graph.nodes.find((node) => node.id === "k8s-workload:platform:default:Deployment:api")).toMatchObject({
      type: "k8s-workload",
      label: "api",
      description: "default / Deployment"
    });
    expect(graph.nodes.find((node) => node.id === "k8s-node:platform:ip-10-0-2-5")).toMatchObject({
      type: "k8s-node",
      label: "ip-10-0-2-5"
    });
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "subnet-public",
          target: "igw-1",
          label: "default route"
        }),
        expect.objectContaining({
          source: "subnet-private",
          target: "nat-1",
          label: "default egress"
        }),
        expect.objectContaining({
          source: "eks:platform",
          target: "subnet-private"
        }),
        expect.objectContaining({
          source: "eks:platform",
          target: "k8s-workload:platform:default:Deployment:api",
          label: "runs workload"
        }),
        expect.objectContaining({
          source: "k8s-workload:platform:default:Deployment:api",
          target: "k8s-node:platform:ip-10-0-2-5",
          label: "scheduled on"
        })
      ])
    );
  });

  it("surfaces missing private egress routes as warnings", () => {
    const inventory = sampleInventory();
    inventory.routeTables = inventory.routeTables.filter((table) => table.RouteTableId !== "rt-private");

    const graph = buildTopologyGraph(inventory);

    expect(graph.warnings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "subnet-no-egress:subnet-private",
          severity: "warning"
        })
      ])
    );
  });
});

function sampleInventory(): AwsInventory {
  return {
    profile: "dev",
    region: "eu-west-1",
    fetchedAt: "2026-05-03T00:00:00.000Z",
    warnings: [],
    vpcs: [
      {
        VpcId: "vpc-1",
        CidrBlock: "10.0.0.0/16",
        State: "available",
        Tags: [{ Key: "Name", Value: "main-vpc" }]
      }
    ],
    subnets: [
      {
        SubnetId: "subnet-public",
        VpcId: "vpc-1",
        AvailabilityZone: "eu-west-1a",
        CidrBlock: "10.0.1.0/24",
        MapPublicIpOnLaunch: true
      },
      {
        SubnetId: "subnet-private",
        VpcId: "vpc-1",
        AvailabilityZone: "eu-west-1a",
        CidrBlock: "10.0.2.0/24",
        MapPublicIpOnLaunch: false
      }
    ],
    routeTables: [
      {
        RouteTableId: "rt-public",
        VpcId: "vpc-1",
        Associations: [{ SubnetId: "subnet-public" }],
        Routes: [{ DestinationCidrBlock: "0.0.0.0/0", GatewayId: "igw-1" }]
      },
      {
        RouteTableId: "rt-private",
        VpcId: "vpc-1",
        Associations: [{ SubnetId: "subnet-private" }],
        Routes: [{ DestinationCidrBlock: "0.0.0.0/0", NatGatewayId: "nat-1" }]
      }
    ],
    internetGateways: [
      {
        InternetGatewayId: "igw-1",
        Attachments: [{ VpcId: "vpc-1", State: "available" }]
      }
    ],
    natGateways: [
      {
        NatGatewayId: "nat-1",
        VpcId: "vpc-1",
        SubnetId: "subnet-public",
        State: "available"
      }
    ],
    vpnGateways: [],
    customerGateways: [],
    vpnConnections: [],
    securityGroups: [
      {
        GroupId: "sg-1",
        GroupName: "eks-workers",
        VpcId: "vpc-1",
        IpPermissions: [{}],
        IpPermissionsEgress: [{}]
      }
    ],
    networkInterfaces: [
      {
        NetworkInterfaceId: "eni-1",
        VpcId: "vpc-1",
        SubnetId: "subnet-private",
        InterfaceType: "interface",
        PrivateIpAddress: "10.0.2.5"
      }
    ],
    eksClusters: [
      {
        name: "platform",
        status: "ACTIVE",
        version: "1.30",
        resourcesVpcConfig: {
          vpcId: "vpc-1",
          subnetIds: ["subnet-private"],
          endpointPrivateAccess: true,
          endpointPublicAccess: false
        }
      }
    ],
    eksNodeGroups: [
      {
        clusterName: "platform",
        nodegroupName: "workers",
        status: "ACTIVE",
        subnets: ["subnet-private"],
        instanceTypes: ["m6i.large"],
        scalingConfig: {
          desiredSize: 2,
          minSize: 1,
          maxSize: 3
        }
      }
    ],
    kubernetesNodes: [
      {
        clusterName: "platform",
        name: "ip-10-0-2-5",
        ready: true,
        instanceId: "i-123",
        instanceType: "m6i.large",
        nodeGroup: "workers",
        zone: "eu-west-1a",
        podCount: 2
      }
    ],
    kubernetesWorkloads: [
      {
        clusterName: "platform",
        namespace: "default",
        kind: "Deployment",
        name: "api",
        desiredReplicas: 2,
        readyReplicas: 2,
        podCount: 2,
        nodeNames: ["ip-10-0-2-5"],
        images: ["example/api:v1"]
      }
    ]
  };
}
