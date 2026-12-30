import original from '../../five/policy.py?raw'
import revised from '../../five/next/policy.py?raw'
import frontier from '../../five/frontier/policy.py?raw'
import type {Edition} from './edition'

// TextEncoder(source) is compared with the registration before execution.
const programs:Record<Edition,string>={1:original,2:revised,3:frontier}
export const source=(id:Edition)=>programs[id]
