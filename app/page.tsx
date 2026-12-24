import PassiveTree from '@/components/PassiveTree';
import styles from './page.module.css';

export default function Page() {
  return (
    <main>
      <PassiveTree />
      <small className={styles.notice}>
        This product isn&apos;t affiliated with or endorsed by Grinding Gear Games in any way.
      </small>
    </main>
  );
}
