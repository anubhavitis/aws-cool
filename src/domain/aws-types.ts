export type AwsTag = {
  Key?: string;
  Value?: string;
};

export type AwsVpc = {
  VpcId?: string;
  CidrBlock?: string;
  State?: string;
  IsDefault?: boolean;
  Tags?: AwsTag[];
};

export type AwsSubnet = {
  SubnetId?: string;
  VpcId?: string;
  AvailabilityZone?: string;
  CidrBlock?: string;
  MapPublicIpOnLaunch?: boolean;
  Tags?: AwsTag[];
};

export type AwsRoute = {
  DestinationCidrBlock?: string;
  DestinationIpv6CidrBlock?: string;
  GatewayId?: string;
  NatGatewayId?: string;
  TransitGatewayId?: string;
  VpcPeeringConnectionId?: string;
  NetworkInterfaceId?: string;
  State?: string;
};

export type AwsRouteTableAssociation = {
  SubnetId?: string;
  Main?: boolean;
};

export type AwsRouteTable = {
  RouteTableId?: string;
  VpcId?: string;
  Associations?: AwsRouteTableAssociation[];
  Routes?: AwsRoute[];
  Tags?: AwsTag[];
};

export type AwsInternetGateway = {
  InternetGatewayId?: string;
  Attachments?: Array<{
    VpcId?: string;
    State?: string;
  }>;
  Tags?: AwsTag[];
};

export type AwsNatGateway = {
  NatGatewayId?: string;
  VpcId?: string;
  SubnetId?: string;
  State?: string;
  Tags?: AwsTag[];
};

export type AwsVpnGateway = {
  VpnGatewayId?: string;
  State?: string;
  Type?: string;
  VpcAttachments?: Array<{
    VpcId?: string;
    State?: string;
  }>;
  Tags?: AwsTag[];
};

export type AwsCustomerGateway = {
  CustomerGatewayId?: string;
  IpAddress?: string;
  State?: string;
  Type?: string;
  Tags?: AwsTag[];
};

export type AwsVpnConnection = {
  VpnConnectionId?: string;
  VpnGatewayId?: string;
  CustomerGatewayId?: string;
  State?: string;
  Type?: string;
  Routes?: Array<{
    DestinationCidrBlock?: string;
    State?: string;
  }>;
  Tags?: AwsTag[];
};

export type AwsSecurityGroup = {
  GroupId?: string;
  GroupName?: string;
  Description?: string;
  VpcId?: string;
  IpPermissions?: unknown[];
  IpPermissionsEgress?: unknown[];
  Tags?: AwsTag[];
};

export type AwsNetworkInterface = {
  NetworkInterfaceId?: string;
  VpcId?: string;
  SubnetId?: string;
  Description?: string;
  InterfaceType?: string;
  PrivateIpAddress?: string;
  Groups?: Array<{
    GroupId?: string;
    GroupName?: string;
  }>;
};

export type AwsEksCluster = {
  name?: string;
  arn?: string;
  status?: string;
  version?: string;
  endpoint?: string;
  certificateAuthority?: {
    data?: string;
  };
  resourcesVpcConfig?: {
    vpcId?: string;
    subnetIds?: string[];
    securityGroupIds?: string[];
    endpointPublicAccess?: boolean;
    endpointPrivateAccess?: boolean;
  };
};

export type AwsEksNodeGroup = {
  clusterName?: string;
  nodegroupName?: string;
  status?: string;
  version?: string;
  subnets?: string[];
  instanceTypes?: string[];
  scalingConfig?: {
    minSize?: number;
    maxSize?: number;
    desiredSize?: number;
  };
};

export type AwsKubernetesNode = {
  clusterName: string;
  name: string;
  ready: boolean;
  instanceId?: string;
  instanceType?: string;
  nodeGroup?: string;
  zone?: string;
  podCount: number;
};

export type AwsKubernetesWorkload = {
  clusterName: string;
  namespace: string;
  kind: string;
  name: string;
  desiredReplicas?: number;
  readyReplicas?: number;
  podCount: number;
  nodeNames: string[];
  images: string[];
};

export type AwsInventoryWarning = {
  id: string;
  severity: "info" | "warning" | "error";
  message: string;
  detail?: string;
};

export type AwsInventory = {
  profile: string;
  region: string;
  fetchedAt: string;
  warnings: AwsInventoryWarning[];
  vpcs: AwsVpc[];
  subnets: AwsSubnet[];
  routeTables: AwsRouteTable[];
  internetGateways: AwsInternetGateway[];
  natGateways: AwsNatGateway[];
  vpnGateways: AwsVpnGateway[];
  customerGateways: AwsCustomerGateway[];
  vpnConnections: AwsVpnConnection[];
  securityGroups: AwsSecurityGroup[];
  networkInterfaces: AwsNetworkInterface[];
  eksClusters: AwsEksCluster[];
  eksNodeGroups: AwsEksNodeGroup[];
  kubernetesNodes?: AwsKubernetesNode[];
  kubernetesWorkloads?: AwsKubernetesWorkload[];
};
