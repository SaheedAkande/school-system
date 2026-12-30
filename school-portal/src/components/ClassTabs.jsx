import { NavLink } from "react-router-dom";
 
// The three things you can do with a class
export default function ClassTabs({ classId }) {
  return (
    <div className="tabs">
      <NavLink to={"/classes/" + classId} end>Broadsheet</NavLink>
      <NavLink to={"/classes/" + classId + "/scores"}>Enter scores</NavLink>
      <NavLink to={"/classes/" + classId + "/attendance"}>Attendance</NavLink>
    </div>
  );
}