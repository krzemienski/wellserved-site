import { Link } from "react-router-dom";
import { api, Gate, useLoad } from "../ui";
import type { Me } from "./s12-home";

/** Tab bar "More" (§2.12): the member screens that don't have their own tab. */
export default function More() {
  const { state, reload } = useLoad(() => api<Me>("me"));
  return (
    <>
      <h1 className="page-title">More</h1>
      <Gate state={state} retry={reload}>
        {(me) => (
          <nav aria-label="More" className="list-cards">
            <Link className="card-row" to="/app/mentorship">Mentorship</Link>
            <Link className="card-row" to="/app/jobs">Jobs</Link>
            {me.careEnabled && <Link className="card-row" to="/app/care">Someone to talk to</Link>}
            <Link className="card-row" to="/app/profile">Profile and privacy</Link>
            <a className="card-row" href="/">Public site</a>
          </nav>
        )}
      </Gate>
    </>
  );
}
