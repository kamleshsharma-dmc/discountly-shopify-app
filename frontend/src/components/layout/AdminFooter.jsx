export default function AdminFooter() {
  return (
    <footer className="admin-footer">
      <div className="admin-footer-content">
        <span>
          &copy; {new Date().getFullYear()} Discountly. All rights reserved.
        </span>
        <span>Admin Console</span>
      </div>
    </footer>
  );
}
