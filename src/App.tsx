import { useEffect, useState } from "react";
import "./App.css";
import { Header } from "./components/Header.tsx";
import { Main } from "./components/Main.tsx";
import { Sidebar } from "./components/Sidebar.tsx";
import { StoreProvider, useStore } from "./lib/store.tsx";

function Layout() {
	const { activeProjects, openSegment, loading, error } = useStore();
	const [draftProjectId, setDraftProjectId] = useState<number | null>(null);

	useEffect(() => {
		if (draftProjectId == null && activeProjects.length > 0) {
			setDraftProjectId(activeProjects[0].id);
		}
	}, [activeProjects, draftProjectId]);

	const selectedId = openSegment ? openSegment.project_id : draftProjectId;

	if (loading) {
		return (
			<div className="app">
				<div className="loading-banner">Loading…</div>
			</div>
		);
	}

	return (
		<div className="app">
			{error && <div className="error-banner">{error}</div>}
			<Header />
			<div className="layout">
				<Sidebar
					selectedProjectId={selectedId}
					onSelectProject={(id) => {
						if (!openSegment) setDraftProjectId(id);
					}}
				/>
				<div className="main">
					<Main
						draftProjectId={draftProjectId}
						setDraftProjectId={setDraftProjectId}
					/>
				</div>
			</div>
		</div>
	);
}

export default function App() {
	return (
		<StoreProvider>
			<Layout />
		</StoreProvider>
	);
}
