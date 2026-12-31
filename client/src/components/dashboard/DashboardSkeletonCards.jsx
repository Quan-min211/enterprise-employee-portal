import React from 'react';

export default function DashboardSkeletonCards({ count = 2 }) {
  return (
    <section className="stack" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <p key={index} className="skeleton skeleton-card" />
      ))}
    </section>
  );
}
