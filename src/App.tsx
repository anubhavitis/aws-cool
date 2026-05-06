import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { fetchProfiles, fetchTopology } from "./api/client";
import { HeaderControls } from "./components/HeaderControls";
import { ResourceDetails } from "./components/ResourceDetails";
import { VisibilityPanel } from "./components/VisibilityPanel";
import { groupTopologyGraph, type TopologyGroupingMode } from "./domain/grouping";
import { defaultRegion } from "./domain/regions";
import type { TopologyGraph } from "./domain/topology";
import {
  defaultVisibility,
  filterTopologyGraph,
  filterTopologyToEks,
  filterTopologyToVpc,
  type VisibilityKey,
  type VisibilityState
} from "./domain/visibility";

const TopologyCanvas = lazy(() => import("./components/TopologyCanvas").then((module) => ({ default: module.TopologyCanvas })));

export function App() {
  const [profiles, setProfiles] = useState<string[]>([]);
  const [profile, setProfile] = useState("");
  const [region, setRegion] = useState(defaultRegion);
  const [graph, setGraph] = useState<TopologyGraph | null>(null);
  const [selectedVpcId, setSelectedVpcId] = useState("");
  const [selectedEksId, setSelectedEksId] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visibility, setVisibility] = useState<VisibilityState>(defaultVisibility);
  const [groupingMode, setGroupingMode] = useState<TopologyGroupingMode>("grouped");

  useEffect(() => {
    let active = true;
    fetchProfiles()
      .then((nextProfiles) => {
        if (!active) return;
        setProfiles(nextProfiles);
        setProfile((current) => current || nextProfiles[0] || "default");
      })
      .catch((requestError: Error) => {
        if (!active) return;
        setError(requestError.message);
        setProfiles(["default"]);
        setProfile("default");
      });
    return () => {
      active = false;
    };
  }, []);

  const vpcOptions = useMemo(() => {
    return (
      graph?.nodes
        .filter((node) => node.type === "vpc")
        .map((node) => ({ id: node.id, label: node.label, description: node.description }))
        .sort((a, b) => a.label.localeCompare(b.label)) ?? []
    );
  }, [graph]);

  const vpcGraph = useMemo(() => (graph ? filterTopologyToVpc(graph, selectedVpcId) : null), [graph, selectedVpcId]);
  const eksOptions = useMemo(() => {
    return (
      vpcGraph?.nodes
        .filter((node) => node.type === "eks-cluster")
        .map((node) => ({ id: node.id, label: node.label, description: node.status }))
        .sort((a, b) => a.label.localeCompare(b.label)) ?? []
    );
  }, [vpcGraph]);
  const eksGraph = useMemo(() => (vpcGraph ? filterTopologyToEks(vpcGraph, selectedEksId) : null), [vpcGraph, selectedEksId]);
  const groupedGraph = useMemo(() => (eksGraph ? groupTopologyGraph(eksGraph, { mode: groupingMode }) : null), [eksGraph, groupingMode]);
  const visibleGraph = useMemo(() => (groupedGraph ? filterTopologyGraph(groupedGraph, visibility) : null), [groupedGraph, visibility]);

  const selectedExists = useMemo(() => {
    return Boolean(
      visibleGraph?.nodes.some((node) => node.id === selectedId) || visibleGraph?.edges.some((edge) => edge.id === selectedId)
    );
  }, [visibleGraph, selectedId]);
  const detailOpen = Boolean(selectedId && selectedExists);

  useEffect(() => {
    if (!selectedExists) setSelectedId(null);
  }, [selectedExists]);

  useEffect(() => {
    if (selectedEksId && !eksOptions.some((cluster) => cluster.id === selectedEksId)) {
      setSelectedEksId("");
    }
  }, [eksOptions, selectedEksId]);

  const handleRefresh = async () => {
    if (!profile) return;
    setLoading(true);
    setError(null);
    try {
      const topology = await fetchTopology(profile, region);
      const firstVpc = topology.nodes.find((node) => node.type === "vpc")?.id ?? "";
      setGraph(topology);
      setSelectedVpcId(firstVpc);
      setSelectedEksId("");
      setSelectedId(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Refresh failed");
    } finally {
      setLoading(false);
    }
  };

  const handleVisibilityChange = (key: VisibilityKey, value: boolean) => {
    setVisibility((current) => ({ ...current, [key]: value }));
  };

  const handleVpcChange = (vpcId: string) => {
    setSelectedVpcId(vpcId);
    setSelectedEksId("");
    setSelectedId(null);
  };

  const handleEksChange = (eksId: string) => {
    setSelectedEksId(eksId);
    setSelectedId(null);
  };

  return (
    <div className="app-shell">
      <HeaderControls
        profiles={profiles}
        profile={profile}
        region={region}
        vpcs={vpcOptions}
        selectedVpcId={selectedVpcId}
        eksClusters={eksOptions}
        selectedEksId={selectedEksId}
        loading={loading}
        onProfileChange={setProfile}
        onRegionChange={setRegion}
        onVpcChange={handleVpcChange}
        onEksChange={handleEksChange}
        onRefresh={handleRefresh}
      />
      {error ? (
        <div className="app-alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}
      {graph?.warnings.length ? (
        <div className="warning-strip">
          {graph.warnings.slice(0, 4).map((warning) => (
            <span key={warning.id}>{warning.message}</span>
          ))}
        </div>
      ) : null}
      <div className={detailOpen ? "workspace workspace-with-details" : "workspace"}>
        <VisibilityPanel
          graph={graph}
          visibility={visibility}
          groupingMode={groupingMode}
          onChange={handleVisibilityChange}
          onGroupingModeChange={setGroupingMode}
        />
        <Suspense fallback={<main className="canvas-viewport"><div className="empty-canvas">Preparing canvas</div></main>}>
          <TopologyCanvas graph={visibleGraph} selectedId={selectedId} onSelect={setSelectedId} />
        </Suspense>
        {detailOpen ? <ResourceDetails graph={visibleGraph} selectedId={selectedId} onClose={() => setSelectedId(null)} /> : null}
      </div>
    </div>
  );
}
