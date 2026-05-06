import { RefreshCw } from "lucide-react";
import { awsRegions } from "../domain/regions";
import { Button } from "./ui/button";
import { Select } from "./ui/select";

type HeaderControlsProps = {
  profiles: string[];
  profile: string;
  region: string;
  vpcs: Array<{ id: string; label: string; description?: string }>;
  selectedVpcId: string;
  eksClusters: Array<{ id: string; label: string; description?: string }>;
  selectedEksId: string;
  loading: boolean;
  onProfileChange: (profile: string) => void;
  onRegionChange: (region: string) => void;
  onVpcChange: (vpcId: string) => void;
  onEksChange: (eksId: string) => void;
  onRefresh: () => void;
};

export function HeaderControls({
  profiles,
  profile,
  region,
  vpcs,
  selectedVpcId,
  eksClusters,
  selectedEksId,
  loading,
  onProfileChange,
  onRegionChange,
  onVpcChange,
  onEksChange,
  onRefresh
}: HeaderControlsProps) {
  return (
    <header className="app-header">
      <div className="brand-block">
        <div className="brand-title">AWS Cool</div>
        <div className="brand-subtitle">{profile || "No profile"} / {region}</div>
      </div>
      <div className="toolbar">
        <Select
          aria-label="AWS profile"
          className="select-profile"
          value={profile}
          onChange={(event) => onProfileChange(event.target.value)}
        >
          {profiles.map((profileName) => (
            <option key={profileName} value={profileName}>
              {profileName}
            </option>
          ))}
        </Select>
        <Select
          aria-label="AWS region"
          className="select-region"
          value={region}
          onChange={(event) => onRegionChange(event.target.value)}
        >
          {awsRegions.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label} ({option.value})
            </option>
          ))}
        </Select>
        <Select
          aria-label="VPC"
          className="select-vpc"
          value={selectedVpcId}
          disabled={vpcs.length === 0}
          onChange={(event) => onVpcChange(event.target.value)}
        >
          {vpcs.length === 0 ? (
            <option value="">No VPC loaded</option>
          ) : (
            vpcs.map((vpc) => (
              <option key={vpc.id} value={vpc.id}>
                {vpc.label}
                {vpc.description ? ` (${vpc.description})` : ""}
              </option>
            ))
          )}
        </Select>
        <Select
          aria-label="EKS cluster"
          className="select-eks"
          value={selectedEksId}
          disabled={eksClusters.length === 0}
          onChange={(event) => onEksChange(event.target.value)}
        >
          {eksClusters.length === 0 ? (
            <option value="">No EKS loaded</option>
          ) : (
            <>
              <option value="">All EKS clusters</option>
              {eksClusters.map((cluster) => (
                <option key={cluster.id} value={cluster.id}>
                  {cluster.label}
                  {cluster.description ? ` (${cluster.description})` : ""}
                </option>
              ))}
            </>
          )}
        </Select>
        <Button
          variant="ghost"
          className="button-icon refresh-button"
          aria-label={loading ? "Refreshing topology" : "Refresh topology"}
          title={loading ? "Refreshing topology" : "Refresh topology"}
          disabled={!profile || loading}
          onClick={onRefresh}
        >
          <RefreshCw className={loading ? "refresh-icon refresh-icon-loading" : "refresh-icon"} size={16} aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
