import {AeosApiClient} from './aeosApiClient.js';
import {AeosServiceProxy} from './aeosServiceProxy.js';
import {aeosServices} from '../aeosServices.js';

export class AeosApiProxy {
  private serviceProxy: AeosServiceProxy;

  constructor(localPort?: number, reusePortForwards: boolean = false) {
    const aeosApiService = aeosServices['aeos-api'];
    this.serviceProxy = new AeosServiceProxy(
      aeosApiService,
      localPort,
      reusePortForwards
    );
  }

  async start(): Promise<AeosApiClient> {
    const aeosApiUrl = await this.serviceProxy.start();
    return new AeosApiClient(aeosApiUrl);
  }

  stop(): void {
    this.serviceProxy.stop();
  }

  isRunning(): boolean {
    return this.serviceProxy.isRunning();
  }

  getLocalUrl(): string {
    return this.serviceProxy.getLocalUrl();
  }
}
