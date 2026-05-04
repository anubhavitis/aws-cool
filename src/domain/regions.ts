export type AwsRegionOption = {
  value: string;
  label: string;
};

export const defaultRegion = "eu-west-1";

export const awsRegions: AwsRegionOption[] = [
  { value: "eu-west-1", label: "Ireland" },
  { value: "eu-west-2", label: "London" },
  { value: "eu-central-1", label: "Frankfurt" },
  { value: "us-east-1", label: "N. Virginia" },
  { value: "us-east-2", label: "Ohio" },
  { value: "us-west-1", label: "N. California" },
  { value: "us-west-2", label: "Oregon" },
  { value: "ap-south-1", label: "Mumbai" },
  { value: "ap-southeast-1", label: "Singapore" },
  { value: "ap-southeast-2", label: "Sydney" },
  { value: "ap-northeast-1", label: "Tokyo" }
];

