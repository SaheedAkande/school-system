import { useState } from "react";
import { SUBJECTS, validateStudent } from "../lib/grading.js";

export default function AddStudentForm({ onAdd }) {
  const [name, setName] = useState("");
  const [scores, setScores] = useState(SUBJECTS.map(() =>""));
  const [error, setError] = useState("");

  function updateScore(index, value) {
    setScores((current) => current.map((s, i) => (i === index ? value : s)));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    const numbers = scores.map((s) => (s === "" ? NaN : Number(s)));
    const problem = validateStudent(name, numbers);
    if (problem) {
      setError(problem);
      return;
    }

    try {
      await onAdd(name, numbers);
      setName("");
      setScores(SUBJECTS.map(() =>""));
      setError("");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
<form onSubmit={handleSubmit}>
<div className="form-grid">
<div className="field">
<label htmlFor="new-name">Student name</label>
<input
            id="new-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
</div>
</div>

<div className="form-grid">
        {SUBJECTS.map((subject, i) => (
<div className="field" key={subject}>
<label htmlFor={"score-" + i}>{subject}</label>
<input
              id={"score-" + i}
              type="number"
              min="0"
              max="100"
              value={scores[i]}
              onChange={(event) => updateScore(i, event.target.value)}
            />
</div>
        ))}
</div>

<button type="submit" className="button solid">
        Add student
</button>
<p className="error">{error}</p>
</form>
  );
}
