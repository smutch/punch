import { invoke } from "@tauri-apps/api/core";
import Database from "@tauri-apps/plugin-sql";
import { useEffect, useState } from "react";
import "./App.css";

type Project = {
	id: number;
	name: string;
};

function App() {
	const [greetMsg, setGreetMsg] = useState("");
	const [name, setName] = useState("");
	const [projects, setProjects] = useState<Project[]>([]);

	async function greet() {
		// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
		setGreetMsg(await invoke("greet", { name }));
	}

	useEffect(() => {
		(async () => {
			const db = await Database.load("sqlite:time-tracker.db");
			setProjects(await db.select("SELECT * FROM project;"));
		})();
	});

	return (
		<main className="container">
			<h1>Welcome to Tauri + React</h1>

			<div className="row">
				<ul>
					{projects.map((project) => (
						<li key={project.id}>{project.name}</li>
					))}
				</ul>
			</div>

			<form
				className="row"
				onSubmit={(e) => {
					e.preventDefault();
					greet();
				}}
			>
				<input
					id="greet-input"
					onChange={(e) => setName(e.currentTarget.value)}
					placeholder="Enter a name..."
				/>
				<button type="submit">Greet</button>
			</form>
			<p>{greetMsg}</p>
		</main>
	);
}

export default App;
