
import { useState } from 'react'
import { supabase } from './supabaseClient'
import './Login.css'

function Login({ onLogin }) {
  const [isSignup, setIsSignup] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setLoading(true)
    setMessage('')

    try {
      if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password
        })

        if (error) throw error

        if (data.session) {
          onLogin(data.session)
        } else {
          setMessage('Account created! Please check your email to verify your account.')
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password
        })

        if (error) throw error

        onLogin(data.session)
      }
    } catch (error) {
      setMessage(error.message)
    }

    setLoading(false)
  }
    async function handleForgotPassword() {
    if (!email.trim()) {
      setMessage('Please enter your email address first.')
      return
    }

    setLoading(true)
    setMessage('')

    const { error } = await supabase.auth.resetPasswordForEmail(
      email.trim(),
      {
        redirectTo: window.location.origin
      }
    )

    if (error) {
      setMessage(error.message)
    } else {
      setMessage('Password recovery email sent! Please check your inbox.')
    }

    setLoading(false)
  }

  return (
    <div className="login-container">
      <div className="login-card">
        <h1>☁ SecureCloud</h1>

        <h2>{isSignup ? 'Create Account' : 'Welcome Back!'}</h2>

        <p>
          {isSignup
            ? 'Create your secure cloud storage account'
            : 'Login to access your files'}
        </p>

        <form onSubmit={handleSubmit}>
                  {!isSignup && (
          <button
            type="button"
            onClick={handleForgotPassword}
            disabled={loading}
          >
            Forgot Password?
          </button>
        )}
          <input
            type="email"
            placeholder="Enter your email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <input
            type="password"
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />

          <button type="submit" disabled={loading}>
            {loading
              ? 'Please wait...'
              : isSignup
                ? 'Sign Up'
                : 'Login'}
          </button>
        </form>

        {message && <p>{message}</p>}

        <p>
          {isSignup
            ? 'Already have an account?'
            : "Don't have an account?"}

          <button
            type="button"
            onClick={() => {
              setIsSignup(!isSignup)
              setMessage('')
            }}
          >
            {isSignup ? 'Login' : 'Sign Up'}
          </button>
        </p>
      </div>
    </div>
  )
}

export default Login
