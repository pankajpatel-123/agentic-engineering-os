import { Footer, Layout, Navbar } from 'nextra-theme-docs'
import { Banner, Head } from 'nextra/components'
import { getPageMap } from 'nextra/page-map'
import { Inter, Geist_Mono } from 'next/font/google'
import 'nextra-theme-docs/style.css'
import './globals.css'
import SidebarActiveSync from './sidebar-active-sync'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap'
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap'
})

export const metadata = {
  // Define your metadata here
  // For more information on metadata API, see: https://nextjs.org/docs/app/building-your-application/optimizing/metadata
  title: "Agentic Engineering OS (AEOS)",
  description: "Open-source tools for running agentic workloads on Kubernetes",
}
const navbar = (
  <Navbar
    logo={<b>AEOS</b>}
    projectLink="https://github.com/pankajpatel-123/agentic-engineering-os"
  
    // ... Your additional navbar options
  />
)
const footer = <Footer>Agentic Engineering OS · Runtime documentation</Footer>
 
export default async function RootLayout({ children }) {
  return (
    <html
      // Not required, but good for SEO
      lang="en"
      // Required to be set
      dir="ltr"
      className={`${inter.variable} ${geistMono.variable}`}
      // Suggested by `next-themes` package https://github.com/pacocoursey/next-themes#with-app
      suppressHydrationWarning
    >
      <Head
      // ... Your additional head options
      >
        {/* Your additional tags should be passed as `children` of `<Head>` element */}
      </Head>
      <body>
        <SidebarActiveSync />
        <Layout
          navbar={navbar}
          pageMap={await getPageMap()}
          docsRepositoryBase="https://github.com/pankajpatel-123/agentic-engineering-os/tree/main/docs"
          footer={footer}
          sidebar={{
            defaultMenuCollapseLevel: 6,
            autoCollapse: false
          }}
          // ... Your additional layout options
        >
          {children}
        </Layout>
      </body>
    </html>
  )
}
