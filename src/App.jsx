
import { useState, useEffect } from 'react'
import './App.css'
import { supabase } from './supabaseClient'
import Login from './Login'

function App() {
  const [files, setFiles] = useState([])
  const [loadingFiles, setLoadingFiles] = useState(true)
  const [session, setSession] = useState(null)
  const [isRecoveringPassword, setIsRecoveringPassword] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [checkingSession, setCheckingSession] = useState(true)
  const [sharedFiles, setSharedFiles] = useState([])
  const [starredFiles, setStarredFiles] = useState([])
useEffect(() => {
  async function getSession() {
    const { data } = await supabase.auth.getSession()
    setSession(data.session)
    setCheckingSession(false)
  }

  getSession()

  const { data: authListener } = supabase.auth.onAuthStateChange(
   (event, newSession) => {
     if (event === 'PASSWORD_RECOVERY') {
      setIsRecoveringPassword(true)
     }
     setSession(newSession)
     setCheckingSession(false)
   }
  )


  return () => {
    authListener.subscription.unsubscribe()
  }
}, [])

  // Load files belonging to the logged-in user
  useEffect(() => {
    async function loadFiles() {
      if (!session) {
        setFiles([])
        setLoadingFiles(false)
        return
      }

      setLoadingFiles(true)

     const { data, error } = await supabase
        .from('files')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
      if (error) {
        console.log('Error loading files:', error.message)
      } else {
        const formattedFiles = data.map(file => ({
          id: file.id,
          name: file.file_name,
          size: Number(file.file_size || 0),
          type: file.file_type,
          storagePath: file.storage_path
        }))

        setFiles(formattedFiles)
      }

      setLoadingFiles(false)
    }

    loadFiles()
  }, [session])

  // Load files shared with the logged-in user
  useEffect(() => {
    async function loadSharedFiles() {
      if (!session) {
        setSharedFiles([])
        return
      }

      const { data, error } = await supabase
        .from('file_shares')
        .select(`
          id,
          permission,
          files (
            id,
            file_name,
            file_size,
            file_type,
            storage_path
          )
        `)
        .ilike('shared_with_email', session.user.email)

      if (error) {
        console.log('Error loading shared files:', error.message)
        return
      }

      const formattedSharedFiles = data
        .filter(share => share.files)
        .map(share => ({
          id: share.files.id,
          name: share.files.file_name,
          size: Number(share.files.file_size || 0),
          type: share.files.file_type,
          storagePath: share.files.storage_path,
          permission: share.permission
        }))

      setSharedFiles(formattedSharedFiles)
    }

    loadSharedFiles()
  }, [session])
  useEffect(() => {
  async function loadStarredFiles() {
    if (!session) {
      setStarredFiles([])
      return
    }

    const { data, error } = await supabase
      .from('starred_files')
      .select('file_id')
      .eq('user_id', session.user.id)

    if (error) {
      console.log('Error loading starred files:', error.message)
      return
    }

    setStarredFiles(data.map(item => item.file_id))
  }

  loadStarredFiles()
}, [session])

   
  const testConnection = async () => {
  const { data, error } = await supabase
    .from('files')
    .select('*')

  if (error) {
    console.log('Supabase connection error:', error.message)
  } else {
    console.log('Supabase connected successfully!', data)
  }
}

  // Calculate total storage used
  const totalSize = files.reduce((total, file) => total + file.size, 0)
  const storageLimit = 1024 * 1024 * 1024

  // Convert bytes into KB or MB
  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B'
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
  }

  // Upload selected files
 async function handleUpload(event) {
  const selectedFiles = Array.from(event.target.files)

  if (!session) {
    alert('Please login first')
    return
  }

  for (const file of selectedFiles) {
    const filePath = `${session.user.id}/${Date.now()}-${file.name}`

    const { data, error } = await supabase.storage
      .from('user-files')
      .upload(filePath, file)

    if (error) {
      alert('Upload failed: ' + error.message)
      continue
    }

    const { error: dbError } = await supabase
      .from('files')
      .insert({
        file_name: file.name,
        file_size: file.size,
        file_type: file.type,
        storage_path: data.path,
        user_id: session.user.id
      })

    if (dbError) {
      alert('File uploaded, but saving file details failed: ' + dbError.message)
      continue
    }
  }

  alert('File upload process completed!')
  event.target.value = ''
}

  // Delete a file
 async function handleDelete(file) {
  const confirmDelete = window.confirm(
    `Are you sure you want to delete ${file.name}?`
  )

  if (!confirmDelete) return

  // Step 1: Delete file from cloud storage
  const { error: storageError } = await supabase.storage
    .from('user-files')
    .remove([file.storagePath])

  if (storageError) {
    alert('Cloud deletion failed: ' + storageError.message)
    return
  }

  // Step 2: Delete file details from database
  const { error: dbError } = await supabase
    .from('files')
    .delete()
    .eq('id', file.id)

  if (dbError) {
    alert('File deleted from storage, but database deletion failed: ' + dbError.message)
    return
  }

  // Step 3: Update website
  setFiles(previousFiles =>
    previousFiles.filter(item => item.id !== file.id)
  )

  alert('File deleted successfully!')
}

async function handlePreview(file) {
  const { data, error } = await supabase.storage
    .from('user-files')
    .createSignedUrl(file.storagePath, 60)

  if (error) {
    alert('Preview failed: ' + error.message)
    return
  }

  window.open(data.signedUrl, '_blank')
}


async function handleShare(file) {
  const recipientEmail = window.prompt(
    'Enter the email address of the person you want to share with:'
  )

  if (!recipientEmail || !recipientEmail.trim()) return

  if (recipientEmail.trim().toLowerCase() ===
      session.user.email.toLowerCase()) {
    alert('You cannot share a file with yourself.')
    return
  }

  const permission = window.prompt(
    'Enter permission: view or download'
  )

  if (!permission) return

  const selectedPermission = permission.trim().toLowerCase()

  if (!['view', 'download'].includes(selectedPermission)) {
    alert('Please enter either view or download.')
    return
  }

  const { error } = await supabase
    .from('file_shares')
    .insert({
      file_id: file.id,
      owner_id: session.user.id,
      shared_with_email: recipientEmail.trim(),
      permission: selectedPermission
    })

  if (error) {
    alert('Sharing failed: ' + error.message)
    return
  }

  alert('File shared successfully!')
}
async function handleStar(file) {
  const isStarred = starredFiles.includes(file.id)

  if (isStarred) {
    const { error } = await supabase
      .from('starred_files')
      .delete()
      .eq('file_id', file.id)
      .eq('user_id', session.user.id)

    if (error) {
      alert('Unable to remove star: ' + error.message)
      return
    }

    setStarredFiles(previous =>
      previous.filter(id => id !== file.id)
    )

  } else {
    const { error } = await supabase
      .from('starred_files')
      .insert({
        file_id: file.id,
        user_id: session.user.id
      })

    if (error) {
      alert('Unable to star file: ' + error.message)
      return
    }

    setStarredFiles(previous => [...previous, file.id])
  }
}

  // Search files
  async function handlePasswordUpdate() {
  if (newPassword.length < 6) {
    alert('Password must contain at least 6 characters.')
    return
  }

  const { error } = await supabase.auth.updateUser({
    password: newPassword
  })

  if (error) {
    alert('Password update failed: ' + error.message)
    return
  }

  alert('Password updated successfully!')

  setNewPassword('')
  setIsRecoveringPassword(false)
}
  const [search, setSearch] = useState('')
  const [activeMenu, setActiveMenu] = useState('Dashboard')

  const filteredFiles = files.filter(file =>
    file.name.toLowerCase().includes(search.toLowerCase())
  )

 if (checkingSession) {
  return <div>Checking login...</div>
}

if (isRecoveringPassword) {
  return (
    <div className="login-container">
      <div className="login-box">
        <h2>Reset Your Password</h2>
        <p>Enter your new password below.</p>

        <input
          type="password"
          placeholder="Enter new password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
        />

        <button onClick={handlePasswordUpdate}>
          Update Password
        </button>
      </div>
    </div>
  )
}

if (!session) {
  return <Login onLogin={setSession} />
}

return (
    <div className="app">

      <aside className="sidebar">
        <h2 className="logo">☁ SecureCloud</h2>

        <p className="menu-title">MENU</p>

        <div
  className={`menu ${activeMenu === 'Dashboard' ? 'active' : ''}`}
  onClick={() => setActiveMenu('Dashboard')}
>
  ▦ Dashboard
</div>

<div
  className={`menu ${activeMenu === 'My Files' ? 'active' : ''}`}
  onClick={() => setActiveMenu('My Files')}
>
  ▤ My Files
</div>

<div
  className={`menu ${activeMenu === 'Shared Files' ? 'active' : ''}`}
  onClick={() => setActiveMenu('Shared Files')}
>
  ↗ Shared Files
</div>

<div
  className={`menu ${activeMenu === 'Starred' ? 'active' : ''}`}
  onClick={() => setActiveMenu('Starred')}
>
  ★ Starred
</div>

        <div className="sidebar-bottom">
          <p className="menu-title">STORAGE</p>
          <div className="storage-small">
            <div className="storage-icon">☁</div>
            <p>Cloud Storage</p>
            <small>{formatSize(totalSize)} used</small>
          </div>
        </div>
      </aside>

      <main className="main">
        {activeMenu === 'Dashboard' && (
 <>

        <header className="topbar">
          <div>
            <h2>Dashboard</h2>
            <p>Welcome to your secure cloud storage!</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
  <div
  className="profile"
  title={session?.user?.email}
>
  {session?.user?.email?.slice(0, 2).toUpperCase()}
</div>

<button
  className="logout-button"
  onClick={async () => {
    await supabase.auth.signOut()
  }}
>
  <span>↪</span> Sign out
</button>
</div>
        </header>

        <section className="welcome">
          <div>
            <h1>Your files, anywhere.</h1>
            <p>Store, manage and access your files securely.</p>
          </div>

          <label className="upload-button">
            + Upload Files
            <input
              type="file"
              multiple
              hidden
              onChange={handleUpload}
            />
          </label>
        </section>

        <section className="stats">
          <div className="stat-card">
            <span>📁</span>
            <p>Total Files</p>
            <h2>{files.length}</h2>
          </div>

<div className="stat-card">
  <span>☁</span>
  <p>Storage Used</p>
  <h2>{formatSize(totalSize)}</h2>

  <div className="storage-progress">
    <div
      className="storage-progress-fill"
      style={{
        width: `${Math.min((totalSize / storageLimit) * 100, 100)}%`
      }}
    ></div>
  </div>

  <small>
    {((totalSize / storageLimit) * 100).toFixed(2)}% of storage target used
  </small>
</div>


          

          <div className="stat-card">
            <span>🔒</span>
            <p>Security</p>
            <h2>Protected</h2>
          </div>
        </section>

        <section className="files-section">

          <div className="files-heading">
            <div>
              <h2>My Files</h2>
              <p>Manage your uploaded documents</p>
            </div>

            <input
              className="search"
              type="text"
              placeholder="Search files..."
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          </div>

          {filteredFiles.length === 0 ? (
            <div className="empty">
              <div className="empty-icon">☁</div>
              <h3>No files found</h3>
              <p>Upload your first file to get started.</p>
            </div>
          ) : (
            <div className="file-list">
              {filteredFiles.map(file => (
                <div className="file-row" key={file.id}>
                  <div className="file-icon">📄</div>

                  <div className="file-info">
                    <h4>{file.name}</h4>
                    <p>{formatSize(file.size)}</p>
                  </div>

                 
<button
  className="download"
  onClick={async () => {
    const { data, error } = await supabase.storage
      .from('user-files')
      .download(file.storagePath)

    if (error) {
      alert('Download failed: ' + error.message)
      return
    }

    const url = URL.createObjectURL(data)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }}
>
  Download
</button>
<button
  className="preview-button"
  onClick={() => handlePreview(file)}
>
  Preview
</button>
<button
  className="star-button"
  onClick={() => handleStar(file)}
>
  {starredFiles.includes(file.id) ? '★ Starred' : '☆ Star'}
</button>


                  <button
                    className="delete-button"
                    onClick={() => handleDelete(file)}
                  >
                    Delete
                  </button>
                  <button
                    className="share-button"
                    onClick={() => handleShare(file)}
                  >
                   Share
                  </button>

                </div>
              ))}
            </div>
          )}

        </section>

        <footer>
          SecureCloud Storage © 2026 | Your files, your control.
        </footer>
          </>
)}


{activeMenu === 'My Files' && (
  <section className="files-section">
    <div className="files-heading">
      <div>
        <h2>My Files</h2>
        <p>Manage all your uploaded documents</p>
      </div>
    </div>

    {filteredFiles.length === 0 ? (
      <div className="empty">
        <h3>No files found</h3>
        <p>Upload your first file to get started.</p>
      </div>
    ) : (
      <div className="file-list">
        {filteredFiles.map(file => (
          <div className="file-row" key={file.id}>
            <div className="file-icon">📄</div>

            <div className="file-info">
              <h4>{file.name}</h4>
              <p>{formatSize(file.size)}</p>
            </div>

            <button
              className="download"
              onClick={async () => {
                const { data, error } = await supabase.storage
                  .from('user-files')
                  .download(file.storagePath)

                if (error) {
                  alert('Download failed: ' + error.message)
                  return
                }

                const url = URL.createObjectURL(data)
                const link = document.createElement('a')
                link.href = url
                link.download = file.name
                link.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 1000)
              }}
            >
              Download
            </button>
            <button
              className="preview-button"
              onClick={() => handlePreview(file)}
            >
              Preview
            </button>
            <button
              className="star-button"
              onClick={() => handleStar(file)}
            >
              {starredFiles.includes(file.id) ? '★ Starred' : '☆ Star'}
            </button>

            <button
              className="delete-button"
              onClick={() => handleDelete(file)}
            >
              Delete
            </button>
            <button
              className="share-button"
              onClick={() => handleShare(file)}
            >
              Share
            </button>
          </div>
        ))}
      </div>
    )}
  </section>
)}


{activeMenu === 'Shared Files' && (
  <section className="files-section">
    <h2>Shared Files</h2>

    <div className="file-list">
      {sharedFiles.length === 0 ? (
        <p>No files have been shared with you yet.</p>
      ) : (
        sharedFiles.map(file => (
          <div className="file-row" key={file.id}>
            <div className="file-icon">📄</div>

            <div className="file-info">
              <h4>{file.name}</h4>
              <p>{formatSize(file.size)}</p>
              <p>Permission: {file.permission}</p>
            </div>

            {file.permission === 'download' && (
              <button
                className="download"
                onClick={async () => {
                  const { data, error } = await supabase.storage
                    .from('user-files')
                    .download(file.storagePath)

                  if (error) {
                    alert('Download failed: ' + error.message)
                    return
                  }

                  const url = URL.createObjectURL(data)
                  const link = document.createElement('a')
                  link.href = url
                  link.download = file.name
                  link.click()
                  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
                }}
              >
                Download
              </button>
            )}
          </div>
        ))
      )}
    </div>
  </section>
)}

{activeMenu === 'Starred' && (
  <section className="files-section">
    <div className="files-heading">
      <div>
        <h2>Starred Files ★</h2>
        <p>Your favourite files are collected here.</p>
      </div>
    </div>

    {files.filter(file => starredFiles.includes(file.id)).length === 0 ? (
      <div className="empty">
        <h3>No starred files yet</h3>
        <p>Star your favourite files to see them here.</p>
      </div>
    ) : (
      <div className="file-list">
        {files
          .filter(file => starredFiles.includes(file.id))
          .map(file => (
            <div className="file-row" key={file.id}>
              <div className="file-icon">📄</div>

              <div className="file-info">
                <h4>{file.name}</h4>
                <p>{formatSize(file.size)}</p>
              </div>

              <button
                className="star-button"
                onClick={() => handleStar(file)}
              >
                ★ Starred
              </button>
            </div>
          ))}
      </div>
    )}
  </section>
)}

      </main>
    </div>
  )
}

export default App
