import { useState } from "react";
import { getGrade } from "./lib/grading.js";

// 1. A component with props
function Greeting({ name, role = "student" }) {
  return (
<p>
      Hello, {name}! You are signed in as a {role}.
</p>
  );
}

// 2. A component with state
function Counter() {
  const [count, setCount] = useState(0);

  return (
<div className="card">
<p>
        Present today: <strong>{count}</strong>
</p>
<button className="button solid small" onClick={() => setCount(count + 1)}>
        Mark present
</button>{""}
<button className="button solid small" onClick={() => setCount(0)}>
        Reset
</button>
</div>
  );
}

// 3. A controlled input and conditional rendering
function GradeChecker() {
  const [score, setScore] = useState("");
  const hasScore = score !== "";

  return (
<div className="card">
<div className="field">
<label htmlFor="quick-score">Average score</label>
<input
          id="quick-score"
          type="number"
          value={score}
          onChange={(event) => setScore(event.target.value)}
        />
</div>
      {hasScore ? (
<p>
          Grade: <strong>{getGrade(Number(score))}</strong>
</p>
      ) : (
<p className="note">Type a score to see its grade.</p>
      )}
</div>
  );
}

// 4. A list, keys, and updating an array in state
function SubjectList() {
  const [subjects, setSubjects] = useState(["Maths", "English"]);
  const [newSubject, setNewSubject] = useState("");

  function addSubject(event) {
    event.preventDefault();
    const trimmed = newSubject.trim();
    if (trimmed === "" || subjects.includes(trimmed)) return;
    setSubjects([...subjects, trimmed]);
    setNewSubject("");
  }

  return (
<div className="card">
<ul>
        {subjects.map((subject) => (
<li key={subject}>{subject}</li>
        ))}
</ul>
<form onSubmit={addSubject}>
<div className="field">
<label htmlFor="new-subject">New subject</label>
<input
            id="new-subject"
            value={newSubject}
            onChange={(event) => setNewSubject(event.target.value)}
          />
</div>
<button type="submit" className="button solid small">
          Add subject
</button>
</form>
</div>
  );
}

export default function Playground() {
  return (
<main className="container">
<h2>React playground</h2>
<Greeting name="Amina" />
<Greeting name="Mr Obi" role="teacher" />
<Counter />
<GradeChecker />
<SubjectList />
</main>
  );
}
