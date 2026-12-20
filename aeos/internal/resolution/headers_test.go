package resolution

import (
	"context"
	"errors"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
	corev1 "k8s.io/api/core/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"
	"k8s.io/apimachinery/pkg/runtime"
	"sigs.k8s.io/controller-runtime/pkg/client"
	"sigs.k8s.io/controller-runtime/pkg/client/fake"

	aeosv1alpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1alpha1"
	aeosv1prealpha1 "github.com/pankajpatel-123/agentic-engineering-os/aeos/api/v1prealpha1"
)

func setupTestClient(objects []client.Object) client.Client {
	scheme := runtime.NewScheme()
	_ = corev1.AddToScheme(scheme)
	_ = aeosv1alpha1.AddToScheme(scheme)

	return fake.NewClientBuilder().
		WithScheme(scheme).
		WithObjects(objects...).
		Build()
}

func TestResolveHeaders(t *testing.T) {
	tests := []struct {
		name           string
		headers        []aeosv1alpha1.Header
		objects        []client.Object
		namespace      string
		want           map[string]string
		wantErr        bool
		wantErrContain string
	}{
		{
			name: "direct header values",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-Custom-Header",
					Value: aeosv1alpha1.HeaderValue{
						Value: "custom-value",
					},
				},
				{
					Name: "Authorization",
					Value: aeosv1alpha1.HeaderValue{
						Value: "Bearer token123",
					},
				},
			},
			namespace: "default",
			want: map[string]string{
				"X-Custom-Header": "custom-value",
				"Authorization":   "Bearer token123",
			},
		},
		{
			name: "header from secret",
			headers: []aeosv1alpha1.Header{
				{
					Name: "Authorization",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							SecretKeyRef: &corev1.SecretKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "api-secret"},
								Key:                  "token",
							},
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.Secret{
					ObjectMeta: metav1.ObjectMeta{Name: "api-secret", Namespace: "default"},
					Data:       map[string][]byte{"token": []byte("secret-token")},
				},
			},
			namespace: "default",
			want: map[string]string{
				"Authorization": "secret-token",
			},
		},
		{
			name: "header from configmap",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-API-Key",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							ConfigMapKeyRef: &corev1.ConfigMapKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "api-config"},
								Key:                  "apikey",
							},
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.ConfigMap{
					ObjectMeta: metav1.ObjectMeta{Name: "api-config", Namespace: "default"},
					Data:       map[string]string{"apikey": "config-key"},
				},
			},
			namespace: "default",
			want: map[string]string{
				"X-API-Key": "config-key",
			},
		},
		{
			name: "missing secret",
			headers: []aeosv1alpha1.Header{
				{
					Name: "Authorization",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							SecretKeyRef: &corev1.SecretKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "missing"},
								Key:                  "token",
							},
						},
					},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "secrets \"missing\" not found",
		},
		{
			name: "missing configmap",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-API-Key",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							ConfigMapKeyRef: &corev1.ConfigMapKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "missing-cm"},
								Key:                  "key",
							},
						},
					},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "configmaps \"missing-cm\" not found",
		},
		{
			name: "missing key in secret",
			headers: []aeosv1alpha1.Header{
				{
					Name: "Authorization",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							SecretKeyRef: &corev1.SecretKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "api-secret"},
								Key:                  "missing-key",
							},
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.Secret{
					ObjectMeta: metav1.ObjectMeta{Name: "api-secret", Namespace: "default"},
					Data:       map[string][]byte{"token": []byte("secret-token")},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "key missing-key not found",
		},
		{
			name: "missing key in configmap",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-API-Key",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							ConfigMapKeyRef: &corev1.ConfigMapKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "api-config"},
								Key:                  "missing-key",
							},
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.ConfigMap{
					ObjectMeta: metav1.ObjectMeta{Name: "api-config", Namespace: "default"},
					Data:       map[string]string{"apikey": "config-key"},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "key missing-key not found",
		},
		{
			name: "mixed direct and reference values",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-Direct",
					Value: aeosv1alpha1.HeaderValue{
						Value: "direct-value",
					},
				},
				{
					Name: "X-From-Secret",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							SecretKeyRef: &corev1.SecretKeySelector{
								LocalObjectReference: corev1.LocalObjectReference{Name: "api-secret"},
								Key:                  "token",
							},
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.Secret{
					ObjectMeta: metav1.ObjectMeta{Name: "api-secret", Namespace: "default"},
					Data:       map[string][]byte{"token": []byte("secret-value")},
				},
			},
			namespace: "default",
			want: map[string]string{
				"X-Direct":      "direct-value",
				"X-From-Secret": "secret-value",
			},
		},
		{
			name: "queryParameterRef returns error",
			headers: []aeosv1alpha1.Header{
				{
					Name: "X-User-ID",
					Value: aeosv1alpha1.HeaderValue{
						ValueFrom: &aeosv1alpha1.HeaderValueSource{
							QueryParameterRef: &aeosv1alpha1.QueryParameterReference{
								Name: "userId",
							},
						},
					},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "queryParameterRef not supported in this context",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			fakeClient := setupTestClient(tt.objects)
			ctx := context.Background()
			got, err := ResolveHeaders(ctx, fakeClient, tt.headers, tt.namespace)

			if tt.wantErr {
				require.Error(t, err)
				if tt.wantErrContain != "" {
					require.ErrorContains(t, err, tt.wantErrContain)
				}
				return
			}

			require.NoError(t, err)
			require.Equal(t, tt.want, got)
		})
	}
}

func TestResolveHeaderValue(t *testing.T) {
	tests := []struct {
		name           string
		header         aeosv1alpha1.Header
		objects        []client.Object
		namespace      string
		want           string
		wantErr        bool
		wantErrContain string
	}{
		{
			name: "direct value",
			header: aeosv1alpha1.Header{
				Name: "X-Custom",
				Value: aeosv1alpha1.HeaderValue{
					Value: "direct-value",
				},
			},
			namespace: "default",
			want:      "direct-value",
		},
		{
			name: "value from secret",
			header: aeosv1alpha1.Header{
				Name: "Authorization",
				Value: aeosv1alpha1.HeaderValue{
					ValueFrom: &aeosv1alpha1.HeaderValueSource{
						SecretKeyRef: &corev1.SecretKeySelector{
							LocalObjectReference: corev1.LocalObjectReference{Name: "api-secret"},
							Key:                  "token",
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.Secret{
					ObjectMeta: metav1.ObjectMeta{Name: "api-secret", Namespace: "default"},
					Data:       map[string][]byte{"token": []byte("secret-token")},
				},
			},
			namespace: "default",
			want:      "secret-token",
		},
		{
			name: "missing value and valueFrom fails",
			header: aeosv1alpha1.Header{
				Name:  "X-Empty",
				Value: aeosv1alpha1.HeaderValue{},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "header value must specify either value or valueFrom",
		},
		{
			name: "valueFrom with no valid source fails",
			header: aeosv1alpha1.Header{
				Name: "X-Invalid",
				Value: aeosv1alpha1.HeaderValue{
					ValueFrom: &aeosv1alpha1.HeaderValueSource{},
				},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "header value must specify either value or valueFrom with a valid source",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			fakeClient := setupTestClient(tt.objects)
			ctx := context.Background()
			got, err := ResolveHeaderValue(ctx, fakeClient, tt.header, tt.namespace)

			if tt.wantErr {
				require.Error(t, err)
				if tt.wantErrContain != "" {
					require.ErrorContains(t, err, tt.wantErrContain)
				}
				return
			}

			require.NoError(t, err)
			require.Equal(t, tt.want, got)
		})
	}
}

func TestResolveHeadersWith(t *testing.T) {
	t.Run("custom resolver success", func(t *testing.T) {
		headers := []aeosv1alpha1.Header{
			{Name: "X-Custom", Value: aeosv1alpha1.HeaderValue{Value: "ignored"}},
			{Name: "X-Other", Value: aeosv1alpha1.HeaderValue{Value: "also-ignored"}},
		}
		resolver := func(_ context.Context, _ client.Client, header aeosv1alpha1.Header, _ string) (string, error) {
			return "resolved-" + header.Name, nil
		}

		fakeClient := setupTestClient(nil)
		got, err := ResolveHeadersWith(context.Background(), fakeClient, headers, "default", resolver)
		require.NoError(t, err)
		require.Equal(t, map[string]string{
			"X-Custom": "resolved-X-Custom",
			"X-Other":  "resolved-X-Other",
		}, got)
	})

	t.Run("custom resolver error", func(t *testing.T) {
		headers := []aeosv1alpha1.Header{
			{Name: "X-Fail", Value: aeosv1alpha1.HeaderValue{Value: "val"}},
		}
		resolver := func(_ context.Context, _ client.Client, _ aeosv1alpha1.Header, _ string) (string, error) {
			return "", fmt.Errorf("resolver boom")
		}

		fakeClient := setupTestClient(nil)
		_, err := ResolveHeadersWith(context.Background(), fakeClient, headers, "default", resolver)
		require.Error(t, err)
		require.ErrorContains(t, err, "failed to resolve header X-Fail")
		require.ErrorContains(t, err, "resolver boom")
	})
}

func TestResolveHeaderValueQueryParameterRef(t *testing.T) {
	header := aeosv1alpha1.Header{
		Name: "X-User-ID",
		Value: aeosv1alpha1.HeaderValue{
			ValueFrom: &aeosv1alpha1.HeaderValueSource{
				QueryParameterRef: &aeosv1alpha1.QueryParameterReference{
					Name: "userId",
				},
			},
		},
	}
	fakeClient := setupTestClient(nil)
	_, err := ResolveHeaderValue(context.Background(), fakeClient, header, "default")
	require.Error(t, err)
	require.ErrorContains(t, err, "queryParameterRef not supported in this context")
}

func TestResolveHeaderValueV1PreAlpha1(t *testing.T) {
	tests := []struct {
		name           string
		header         aeosv1prealpha1.Header
		objects        []client.Object
		namespace      string
		want           string
		wantErr        bool
		wantErrContain string
	}{
		{
			name: "direct value",
			header: aeosv1prealpha1.Header{
				Name: "X-Custom",
				Value: aeosv1alpha1.HeaderValue{
					Value: "direct-value",
				},
			},
			namespace: "default",
			want:      "direct-value",
		},
		{
			name: "value from secret",
			header: aeosv1prealpha1.Header{
				Name: "Authorization",
				Value: aeosv1alpha1.HeaderValue{
					ValueFrom: &aeosv1alpha1.HeaderValueSource{
						SecretKeyRef: &corev1.SecretKeySelector{
							LocalObjectReference: corev1.LocalObjectReference{Name: "my-secret"},
							Key:                  "api-key",
						},
					},
				},
			},
			objects: []client.Object{
				&corev1.Secret{
					ObjectMeta: metav1.ObjectMeta{Name: "my-secret", Namespace: "test-ns"},
					Data:       map[string][]byte{"api-key": []byte("key-value")},
				},
			},
			namespace: "test-ns",
			want:      "key-value",
		},
		{
			name: "missing value and valueFrom",
			header: aeosv1prealpha1.Header{
				Name:  "X-Empty",
				Value: aeosv1alpha1.HeaderValue{},
			},
			namespace:      "default",
			wantErr:        true,
			wantErrContain: "header value must specify either value or valueFrom",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			fakeClient := setupTestClient(tt.objects)
			got, err := ResolveHeaderValueV1PreAlpha1(context.Background(), fakeClient, tt.header, tt.namespace)

			if tt.wantErr {
				require.Error(t, err)
				if tt.wantErrContain != "" {
					require.ErrorContains(t, err, tt.wantErrContain)
				}
				return
			}

			require.NoError(t, err)
			require.Equal(t, tt.want, got)
		})
	}
}

func TestResolveFromSecretReturnsCtxErrorWhenCanceled(t *testing.T) {
	fakeClient := setupTestClient([]client.Object{
		&corev1.Secret{
			ObjectMeta: metav1.ObjectMeta{Name: "my-secret", Namespace: "default"},
			Data:       map[string][]byte{"token": []byte("value")},
		},
	})
	secretRef := &corev1.SecretKeySelector{
		LocalObjectReference: corev1.LocalObjectReference{Name: "my-secret"},
		Key:                  "token",
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, err := ResolveFromSecret(ctx, fakeClient, secretRef, "default")
	require.Error(t, err)
	require.True(t, errors.Is(err, context.Canceled), "expected ctx.Canceled, got: %v", err)
	require.NotContains(t, err.Error(), "failed to get secret", "should not wrap with k8s-flavored prefix when ctx is canceled")
}

func TestResolveFromConfigMapReturnsCtxErrorWhenCanceled(t *testing.T) {
	fakeClient := setupTestClient([]client.Object{
		&corev1.ConfigMap{
			ObjectMeta: metav1.ObjectMeta{Name: "my-cm", Namespace: "default"},
			Data:       map[string]string{"k": "v"},
		},
	})
	cmRef := &corev1.ConfigMapKeySelector{
		LocalObjectReference: corev1.LocalObjectReference{Name: "my-cm"},
		Key:                  "k",
	}

	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, err := ResolveFromConfigMap(ctx, fakeClient, cmRef, "default")
	require.Error(t, err)
	require.True(t, errors.Is(err, context.Canceled), "expected ctx.Canceled, got: %v", err)
	require.NotContains(t, err.Error(), "failed to get configMap", "should not wrap with k8s-flavored prefix when ctx is canceled")
}
