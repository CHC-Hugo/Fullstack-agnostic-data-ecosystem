import { useEffect, useState } from 'react';
import { useUser } from '@faehq/react';
import { createUserEntityService } from '@faehq/core';

export async function getServerSideProps() {
  return { props: { initial: await createUserEntityService().fetch('1') } };
}

export default function Home({ initial }) {
  const [id, select] = useState(null);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const state = useUser(id);
  return <main data-ready={ready}>
    <output>{id ? state.data?.name ?? state.status : initial.name}</output>
    <button onClick={() => select('2')}>Next</button>
    <button onClick={() => select('missing')}>Missing</button>
    <button onClick={() => select(null)}>Reset</button>
  </main>;
}
