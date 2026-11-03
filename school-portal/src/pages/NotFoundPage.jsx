import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
<main className="container">
<h2>Page not found</h2>
<p>
<Link to="/dashboard">Go to the dashboard</Link>
</p>
</main>
  );
}
