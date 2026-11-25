import { Link, useLocation } from "react-router";

export default function RecordLink({ id, ...props }) {
  const { pathname, search } = useLocation();
  return <Link {...props} to={`/record/${id}`} state={{ catalogFrom: pathname + search }} />;
}
