import ContributionScreen from '../components/ContributionScreen';
import { webPageMetadata } from '../helpers/webMetadata.mjs';

export const generateMetadata = () => webPageMetadata('/submissions');

export default function Submissions() {
  return <ContributionScreen />;
}
