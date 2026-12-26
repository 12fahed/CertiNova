import { inject, provide, type InjectionKey } from 'vue'
import { useSession, type Session } from '@/database/session.ts'
import { createAssetStore } from '@/lib/render/asset-store.ts'
import { createRenderService, type RenderService } from '@/lib/render/render-service.ts'

const key: InjectionKey<RenderService> = Symbol('render-service')
const services = new WeakMap<Session, RenderService>()

/** One render service per open database: decoded images and PDF rasters are shared by screens. */
export function renderServiceFor(session: Session): RenderService {
  let service = services.get(session)
  if (!service) {
    service = createRenderService({
      assets: createAssetStore(session.db.data, () => session.workspaceId.value),
    })
    services.set(session, service)
  }
  return service
}

/** Tests and other hosts can provide their own service. */
export function provideRenderService(service: RenderService): void {
  provide(key, service)
}

export function useRenderService(): RenderService {
  return inject(key, null) ?? renderServiceFor(useSession())
}
